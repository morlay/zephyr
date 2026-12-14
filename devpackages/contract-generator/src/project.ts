// **AST 投影**：从上游源码读出 contract 的成员面与 endpoint 的 `@Remote` 方法面。
//
// 只做「读」，不做「怎么排」——渲染在 `render.ts`。
//
// 为什么从源码读而不是从 typert 产物：产物的 `typeSymbol` 对内联类型只有
// `#terminal/attach:result` 这种字符串（拿不到形状），源码的 `returnType` 是真类型，
// `AbortSignal` 与泛型自然就对。
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  fieldNodes,
  type Node,
  fieldNode,
  fieldText,
  fieldValue,
  kindOf,
  nameOf,
  parseSync,
  walkAll,
  type ParsedFile,
} from "./oxc.ts";

/** 一个 contract 成员。 */
export interface ContractMember {
  /** 成员名。 */
  readonly name: string;
  /** 上游那个类的成员形态：`getter` / `method` / `property`。 */
  readonly kind: "getter" | "method" | "property";
  /**
   * **签名原文**（源码切片）：`(spec: JobSpec): JobId` 或 `: JobView`（属性只有类型部分）。
   *
   * 为什么要抄原文而不是写 `Parameters<X["m"]>` / `ReturnType<X["m"]>`：
   * - 可读性：那些包装要跳去上游看；完整签名一眼看到形参与类型；
   * - **类型谓词**：`ReturnType` 会把 `e is X` 压成 boolean；
   * - IDE 跳转与重载也都在原文里。
   *
   * 这与 endpoint 面从 `TypertRemoteMap` 抄签名是同一套做法：**产物/源码就是答案，别重建它**。
   */
  readonly signature?: string | undefined;
  /**
   * 签名里**类型位置**引用的名字（AST 抽的，不是正则）。
   *
   * 为什么不能用签名文本 + 正则：签名里同时有
   * - 类型引用（`spec: JobSpec`）、
   * - **值引用**（`ReturnType<typeof observeJobOutput>` 里的函数名）、
   * - **命名空间别名**（`import * as McpClient` 之后 `McpClient.X` 里的 `McpClient`）。
   * 三者文本上都像「大写开头的名字」，但只有第一种能当类型 import。
   * （实测：`McpClient` 是 `import * as` 的别名、`ApprovalCommand` 是 React 组件。）
   */
  readonly typeRefs?: readonly string[] | undefined;
}

/** 一个 `@Remote` 方法。 */
export interface RemoteMethodFact {
  /** 方法名。 */
  readonly name: string;
  /** `stream` 或 `request`（`@Remote` 默认）。 */
  readonly mode: "request" | "stream";
  /** **wire 上真传的**形参名（`signal` 这类 cancellation 不入）。 */
  readonly parameters: readonly string[];
}

/** 一个上游包的 endpoint 面事实。 */
export interface RemoteFacts {
  /** `super(ctx, "<服务名>", { namespace: "<组名>" })` 的组名。 */
  readonly namespace: string;
  readonly methods: readonly RemoteMethodFact[];
}

/** 可实例化的类成员节点类型（`abstract` 与具体两种都要）。 */
const MEMBER_KINDS: ReadonlySet<string> = new Set([
  "MethodDefinition",
  "PropertyDefinition",
  "TSAbstractMethodDefinition",
  "TSAbstractPropertyDefinition",
]);

/**
 * 从一份源码里找一个类声明（同名取**最后一个**：上游常有 re-export 引用）。
 * @param files - 解析结果。
 * @param className - 类名。
 * @returns 类声明节点；找不到 `undefined`。
 */
/**
 * 一个名字的**全部**声明（模块增补会有多份）。
 *
 * TypeScript 允许 `declare module './rpc.ts' { interface X { … } }` 这种方式给同一个接口加成员，
 * 上游用得很实：`HostConnectionHandle` 的 `rpc` / `fetch` / `browserPeer` / `admit` 在 `rpc.ts`，
 * `authentication` 在 `authentication.ts`。只读第一份就会得到残缺契约（实测只剩 `authentication`）。
 * @param files - 该包的解析结果。
 * @param className - 声明名。
 * @returns 全部声明节点（按文件顺序）。
 */
function declarationsOf(files: readonly ParsedFile[], className: string): Node[] {
  const found: Node[] = [];
  for (const file of files) {
    for (const statement of fieldNodes(file.program, "body")) {
      if (kindOf(statement) !== "ExportDefaultDeclaration") continue;
      const declaration = fieldNode(statement, "declaration");
      if (declaration === undefined) continue;
      const kind = kindOf(declaration);
      if (kind !== "ClassDeclaration" && kind !== "TSInterfaceDeclaration") continue;
      const declaredName = nameOf(fieldNode(declaration, "id"));
      if (declaredName !== undefined && declaredName !== className) continue;
      if (!found.includes(declaration)) found.push(declaration);
    }
    walkAll(file.program, (node) => {
      const kind = kindOf(node);
      if (kind !== "ClassDeclaration" && kind !== "TSInterfaceDeclaration") return;
      if (nameOf(fieldNode(node, "id")) !== className) return;
      if (!found.includes(node)) found.push(node);
    });
  }
  return found;
}

/**
 * 一个名字的**第一个**声明（找得到就算）。
 *
 * **`export default class X` 要单独认**：它在 AST 里是 `ExportDefaultDeclaration` 包着
 * `ClassDeclaration`。实测 `UiResponsiveService` 就是这种——只按语句层的 `id.name` 找会得到空契约。
 * **认 class 与 interface 两种**：上游的 `Context` 服务类型有 38 个是 interface
 * （`CuaPrograms` / `Shortcuts` / `UiSessionService` …）。
 * @param files - 该包的解析结果。
 * @param className - 声明名。
 * @returns 第一个声明节点。
 */
function classOf(files: readonly ParsedFile[], className: string): Node | undefined {
  return declarationsOf(files, className)[0];
}

/**
 * 一个类成员的**签名原文**（源码切片）。
 *
 * 方法给 `(形参): 返回`；getter / 属性给 `: 类型`。取不到时 `undefined`（渲染层退回索引访问）。
 * @param file - 解析结果（要 `source`）。
 * @param member - 成员节点。
 * @param isMethod - 是不是方法。
 * @returns 签名原文。
 */
function signatureOfMember(
  file: ParsedFile,
  member: Node,
  isMethod: boolean,
): { readonly signature: string; readonly typeRefs: readonly string[] } | undefined {
  if (isMethod) {
    // **两种方法形态**：class 的 `MethodDefinition`（类型在 `value` 这个 `FunctionExpression` 上）与
    // interface 的 `TSMethodSignature`（没有 `value`，类型直接挂在成员上）。只认前者会让所有
    // `declare module` 增补出来的方法（`typert` 的 7 个、`slots.inject`、`config-forms.whileServed`）
    // 退回 `Parameters<X["m"]>`。
    const holder = fieldNode(member, "value") ?? member;
    const params = fieldNodes(holder, "params");
    const returned = fieldNode(holder, "returnType", "typeAnnotation");
    const paramsText = params
      .map((param) => sliceNode(file, param))
      .filter((text): text is string => text !== undefined);
    if (paramsText.length !== params.length) return undefined;
    // **泛型参数要带上**：`append<K extends keyof X>(...)` 的 `<K ...>` 挂在
    // `typeParameters` 上，漏了它产物里就是 `type: K` 而 K 未声明（实测 `dsh-timeline`）。
    const generics = sliceNode(file, fieldNode(holder, "typeParameters"));
    const genericsText = generics === undefined ? "" : generics;
    const returnedText = returned === undefined ? "void" : (sliceNode(file, returned) ?? "void");
    return {
      signature: genericsText + "(" + paramsText.join(", ") + "): " + returnedText,
      typeRefs: typeRefsOf(member),
    };
  }
  // getter：`value` 是 `FunctionExpression`，类型在它的 `returnType` 上。
  const value = fieldNode(member, "value");
  const getterReturned = fieldNode(value, "returnType", "typeAnnotation");
  if (getterReturned !== undefined) {
    const text = sliceNode(file, getterReturned);
    if (text !== undefined) return { signature: ": " + text, typeRefs: typeRefsOf(member) };
  }
  // 属性：`typeAnnotation` 直接挂在成员上。
  const annotation = fieldNode(member, "typeAnnotation", "typeAnnotation");
  if (annotation !== undefined) {
    const text = sliceNode(file, annotation);
    if (text !== undefined) return { signature: ": " + text, typeRefs: typeRefsOf(member) };
  }
  return undefined;
}

/**
 * 一个节点下**类型位置**出现的名字（AST 遍历，不靠正则）。
 *
 * 只收这两种形态：
 * - `TSTypeReference` 的 `typeName`（`JobSpec` / `ReadonlyArray<JobSpec>` 里的两个都收）；
 * - `TSTypeQuery` 的 `exprName`（`typeof foo`）——**但 `typeof` 之后的名字是值不是类型**，
 *   所以这里**不收**（返回它会让下游去找一个"类型"却找到函数/常量）。
 *
 * 明确排除：
 * - `TSQualifiedName` 的**左侧**（`McpClient.ListResult` 里的 `McpClient` 是命名空间别名，不是类型）；
 * - 任何非类型位置的标识符（组件名、函数名、变量名）。
 * @param node - 起点（成员的 `typeAnnotation` / `params` / `returnType`）。
 * @returns 类型名列表（去重、源码顺序）。
 */
function typeRefsOf(node: Node | undefined): string[] {
  const found: string[] = [];
  if (node === undefined) return found;
  const visit = (current: unknown): void => {
    if (typeof current !== "object" || current === null) return;
    const candidate = current;
    const kind = kindOf(candidate);
    if (kind === "TSTypeReference") {
      const typeName = fieldNode(candidate, "typeName");
      // `McpClient.ListResult` 是 `TSQualifiedName`：**左側是命名空间别名**，它的类型身份在 import 里
      // （`import type { z } from "zod"`）。签名照原文写了 `z.core.…`，不 import 它产物就是 TS2503
      // （实测 `typert` 的 `toJSONSchema`）。所以左侧也要收。
      // **`TSQualifiedName` 是嵌套的**：`z.core.JSONSchema.BaseSchema` 是三层 QualifiedName，
      // 只取一层 `left` 得到的是下一个 QualifiedName，不是那个标识符。递归取最左。
      let head = typeName;
      while (head !== undefined && kindOf(head) === "TSQualifiedName")
        head = fieldNode(head, "left");
      if (head !== undefined && kindOf(head) === "Identifier") {
        const name = nameOf(head);
        if (name !== undefined) found.push(name);
      }
    }
    // **`TSTypeQuery`（`typeof X`）整棵子树跳过**：里面的 X 是值。
    if (kind === "TSTypeQuery") return;
    for (const value of Object.values(candidate)) {
      if (Array.isArray(value)) {
        for (const item of value) visit(item);
        continue;
      }
      visit(value);
    }
  };
  visit(node);
  return [...new Set(found)];
}
/**
 * 一个节点的源码原文。
 * @param file - 解析结果。
 * @param node - 节点。
 * @returns 原文；范围不可用时 `undefined`。
 */
function sliceNode(file: ParsedFile, node: Node | undefined): string | undefined {
  if (node === undefined) return undefined;
  const start = node["start"];
  const end = node["end"];
  if (typeof start !== "number" || typeof end !== "number") return undefined;
  return file.source.slice(start, end).trim();
}

/**
 * 一个上游 **interface** 的公开成员面。
 *
 * AST 形态与 class 不同，这四点必须分开处理：
 * - 成员是 `TSMethodSignature` / `TSPropertySignature`（class 那边是 `MethodDefinition` /
 *   `PropertyDefinition`），**没有 `value`**（interface 方法没有方法体）；
 * - **没有 `accessibility` / `static`**——interface 成员天生公开，按 class 的规则过滤会把它们全滤掉；
 * - **没有 getter / setter**：`readonly x: T` 等价于 getter，统一记 `property` 即可；
 * - 成员挂在 `body.body`（`TSInterfaceBody`），路径与 class 的一样。
 * @param declaration - `TSInterfaceDeclaration` 节点。
 * @returns 成员列表（源码顺序）。
 */
function interfaceMembersOf(file: ParsedFile, declaration: Node): ContractMember[] {
  const members: ContractMember[] = [];
  for (const member of fieldNodes(declaration, "body", "body")) {
    const kind = kindOf(member) ?? "";
    if (kind !== "TSMethodSignature" && kind !== "TSPropertySignature") continue;
    const name = nameOf(fieldNode(member, "key"));
    if (name === undefined || name.startsWith("#")) continue;
    members.push({
      name,
      kind: kind === "TSMethodSignature" ? "method" : "property",
      // interface 的签名在成员节点自己身上（`params` / `returnType` / `typeAnnotation`），
      // 没有 class 那层 `value` —— 见下面的 `signatureOfInterfaceMember`。
      signature: signatureOfInterfaceMember(file, member, kind === "TSMethodSignature"),
      // 类型位置的名字同样从 AST 抽（不靠正则扫签名文本）。
      typeRefs: typeRefsOf(member),
    });
  }
  return members;
}

/**
 * 一个 **interface** 成员的签名原文。
 *
 * 与 class 的差别：签名**直接在成员节点上**，没有 `value` 那一层。
 * @param file - 解析结果。
 * @param member - 成员节点。
 * @param isMethod - 是不是方法。
 * @returns 签名原文；取不到时 `undefined`。
 */
/**
 * 一个方法/函数的**类型参数段**原文（`<K extends keyof M>`）；没有则空串。
 *
 * **必须一起抄**：签名正文里的 `K` 全靠它绑定。丢了它不是「少抄一段」，而是让整条签名变成
 * 「引用了无出处的名字」→ 该成员退回 `Parameters<…>` / `ReturnType<…>` 兜底，而那条**会把泛型拍平**
 * （实测 `contextMenus.register<K>` 被投影成 `register(...args: Parameters<…>)`，调用方拿不到 `K` 的精确类型）。
 * @param file - 解析结果（切片要用 `source`）。
 * @param member - 成员节点。
 * @returns `<…>` 或空串。
 */
function typeParametersOf(file: ParsedFile, member: Node): string {
  const parameters = fieldNode(member, "typeParameters");
  if (parameters === undefined) return "";
  return sliceNode(file, parameters) ?? "";
}

function signatureOfInterfaceMember(
  file: ParsedFile,
  member: Node,
  isMethod: boolean,
): string | undefined {
  const returned = fieldNode(member, "returnType", "typeAnnotation");
  if (isMethod) {
    const params = fieldNodes(member, "params");
    const paramsText = params
      .map((param) => sliceNode(file, param))
      .filter((text): text is string => text !== undefined);
    if (paramsText.length !== params.length) return undefined;
    const returnedText = returned === undefined ? "void" : (sliceNode(file, returned) ?? "void");
    // **类/方法签名的类型参数必须一起抄**：`register<K extends keyof M>(x: C<K>): R` 少了 `<K …>`，
    // 签名里的 `K` 就是无出处的裸名字 → 该成员只能退回 `Parameters<…>` 兜底，而那条**会把泛型拍平**。
    return typeParametersOf(file, member) + "(" + paramsText.join(", ") + "): " + returnedText;
  }
  const annotation = fieldNode(member, "typeAnnotation", "typeAnnotation");
  if (annotation === undefined) return undefined;
  const text = sliceNode(file, annotation);
  return text === undefined ? undefined : ": " + text;
}

/**
 * 一个上游类的**公开成员面**（contract 投影的基准）。
 *
 * 口径：
 * - 只认 `MEMBER_KINDS` 里的四种节点（`abstract` 方法在 AST 里是 `TSAbstractMethodDefinition`，
 *   漏了它 `SubprocessRuntime` 会只剩 `constructor`）；
 * - 排除 `constructor`、`private` / `protected`、`#` 开头的私有名、`static`；
 * - getter 记 `getter`（上游 `get sandboxMode()` → 契约里 `readonly sandboxMode`），方法记 `method`，
 *   字段记 `property`。
 * @param files - 该包的解析结果。
 * @param className - 类名（`Context` 的类型名）。
 * @returns 成员列表（源码顺序）；找不到类时给空。
 */
/**
 * 哪些文件用 `declare module '<目标包>'` 给 `typeName` 增补了成员。
 *
 * 上游有一类包**自己不声明 `Context` 服务**，只用模块增补给别人的接口加成员：
 * `dsh-typert-registry/src/index.ts:17` 的 `declare module '@deepseek-ai/dsh-typert-protocol' {
 * interface TypertRegistryContract { register(…) … } }`。TypeScript 看到的是一个类型，
 * 生成器只读声明所在的那个包就会漏掉这些成员（`typert` 会只剩 5 个数据属性）。
 *
 * **判据只看「模块名 + 接口名」两件**，不是「同名就合并」——按名字合并会把两个不相干包里的
 * 同名接口串到一起。
 * @param files - 候选解析结果（该 owner 下全部上游包）。
 * @param targetPackage - 被增补的包名（上游 `declare module` 后面那个字面量）。
 * @param typeName - 被增补的接口名。
 * @returns 含该增补的文件。
 */
export function moduleAugmentationFiles(
  files: readonly ParsedFile[],
  targetPackage: string,
  typeName: string,
): ParsedFile[] {
  const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const pattern = new RegExp(
    "declare module [\"']" +
      escape(targetPackage) +
      "[\"'][\\s\\S]*?interface\\s+" +
      escape(typeName) +
      "\\b",
    "u",
  );
  return files.filter((file) => pattern.test(file.source));
}

/**
 * 一个契约的成员（含沿 `extends` 链补上的父接口成员）。
 * @param files - 目标包（+ 模块增补）的解析结果。
 * @param className - 契约名。
 * @param externals - **跨包父接口**所在的包（父接口名 → 那个包的解析结果）。上游把面拆在多个包时
 *   （`ClientRemote extends TypertClientRemote`），只在本包找父接口会让契约静默少一批成员。
 * @returns 成员表（同名取先到的那一份）。
 */
export function membersOf(
  files: readonly ParsedFile[],
  className: string,
  externals?: ReadonlyMap<
    string,
    { readonly packageName: string; readonly files: readonly ParsedFile[] }
  >,
): ContractMember[] {
  const pool =
    externals === undefined || externals.size === 0
      ? files
      : [...files, ...[...externals.values()].flatMap((each) => each.files)];
  const declaration = classOf(pool, className);
  if (declaration === undefined) return [];
  // interface 与 class 的成员形态不同，分开走（见 `interfaceMembersOf`）。
  if (kindOf(declaration) === "TSInterfaceDeclaration") {
    // **interface 的 `extends` 也要跟**：`UiSessionService extends UiSession` 的成员全在父接口上，
    // 只读自己那一层会得到空令牌（实测 `ui-session.contract.ts` 是空的）。
    const collected = new Map<string, ContractMember>();
    // **父接口可能来自另一个文件**：按名字在整包里找它、取它自己的 file（切片要用对 source）。
    const fileOfDeclaration = (target: Node): ParsedFile | undefined =>
      pool.find((item) => {
        let hit = false;
        walkAll(item.program, (candidate) => {
          if (candidate === target) hit = true;
        });
        return hit;
      });
    const visitInterface = (node: Node, seen: ReadonlySet<string>): void => {
      const own = nameOf(fieldNode(node, "id")) ?? "";
      if (seen.has(own)) return;
      const next = new Set([...seen, own]);
      const owner = fileOfDeclaration(node);
      if (owner !== undefined) {
        for (const member of interfaceMembersOf(owner, node)) {
          if (!collected.has(member.name)) collected.set(member.name, member);
        }
      }
      for (const heritage of fieldNodes(node, "extends")) {
        const parentName = nameOf(fieldNode(heritage, "expression") ?? heritage);
        if (parentName === undefined) continue;
        const parent = classOf(pool, parentName);
        if (parent !== undefined && kindOf(parent) === "TSInterfaceDeclaration") {
          visitInterface(parent, next);
        }
      }
    };
    // **全部声明都走一遍**：模块增补把成员分散在多处（`HostConnectionHandle` 的 `rpc` / `fetch` /
    // `admit` 在 `rpc.ts`，`authentication` 在 `authentication.ts`），只读第一份就是残缺契约。
    for (const each of declarationsOf(pool, className)) visitInterface(each, new Set());
    return [...collected.values()];
  }
  const members: ContractMember[] = [];
  for (const member of fieldNodes(declaration, "body", "body")) {
    if (!MEMBER_KINDS.has(kindOf(member) ?? "")) continue;
    // 声明来自哪个文件（切片要用对 source）——`classOf` 只返回节点，这里反查一次。
    const declarationFile: ParsedFile | undefined =
      pool.find((item) => {
        let hit = false;
        walkAll(item.program, (candidate) => {
          if (candidate === declaration) hit = true;
        });
        return hit;
      }) ?? pool[0];
    const accessibility = fieldText(member, "accessibility");
    if (accessibility === "private" || accessibility === "protected") continue;
    if (fieldValue(member, "static") === true) continue;
    const name = nameOf(fieldNode(member, "key"));
    if (name === "constructor") {
      // **构造函数参数属性**（`constructor(ctx: Context, public config: Config)`）也是公开成员：
      // `public config` / `readonly config` 会被 TS 编成实例字段，消费方读得到它。
      // 漏读会让覆盖守卫报「契约少了 `config`」（实测 `dsh-permission` 的 `ApprovalService`）。
      for (const param of fieldNodes(member, "value", "params")) {
        // 参数属性在 AST 里是 `TSParameterProperty`，名字在它的 `parameter` 字段里
        // （不是 `left`——那是赋值模式用的）。实测：`kind=TSParameterProperty accessibility=public`，
        // 而 `nameOf(param)` 返回 `undefined`。
        if (kindOf(param) !== "TSParameterProperty") continue;
        // **私有 / 受保护的参数属性不是面的一部分**（与上面普通成员的判据同一条，但这条分支原先漏了）：
        // `constructor(private readonly ctx: Context)` 会被 TS 编成实例字段，`T["ctx"]` 索引访问也**合法**，
        // 于是它既不会让覆盖守卫红（`keyof` 排除私有）、也不会让产物编不过——只能靠人读产物发现。
        // 实测泄漏 4 处：`sidebarRightTabs.ctx` / `sidebarRight.tabs` `sidebarRight.host` /
        // `settingsForms.ownerContext` / `locale.bootstrap`。投进契约等于逼实现去暴露上游的私货
        // （`sidebar-right` 更狠：我们实现类的 `private tabs` 是**句柄类型**，与契约要求的
        // `readonly tabs: SidebarRightTabRegistry` 同名不同型）。
        const paramAccessibility = fieldText(param, "accessibility");
        if (paramAccessibility === "private" || paramAccessibility === "protected") continue;
        const inner = fieldNode(param, "parameter");
        const paramName = nameOf(inner);
        if (paramName !== undefined) members.push({ name: paramName, kind: "property" });
      }
      continue;
    }
    if (name === undefined || name.startsWith("#")) continue;
    const kind = kindOf(member) ?? "";
    const isMethod = kind.includes("Method");
    const accessor = fieldText(member, "kind");
    // **getter 要按「非方法」取签名**：
    // 上游 `get sandboxMode(): SandboxMode | undefined` 在 AST 里是 `MethodDefinition`（`isMethod` 为 true），
    // 但它的类型挂在 `value.returnType` 上，按方法取会拼成 `(…)` 形态，再被渲染成
    // `abstract readonly sandboxMode()`——`readonly` 加在方法上是 TS1024（实测 12 处）。
    const isAccessorGetter = accessor === "get";
    members.push({
      name,
      kind: isMethod ? (isAccessorGetter ? "getter" : "method") : "property",
      ...(declarationFile === undefined
        ? {}
        : (() => {
            const detail = signatureOfMember(
              declarationFile,
              member,
              isMethod && !isAccessorGetter,
            );
            return detail === undefined
              ? {}
              : { signature: detail.signature, typeRefs: detail.typeRefs };
          })()),
    });
  }
  return members;
}
/**
 * 递归列一个目录下的 `.ts`（跳过 `node_modules` / `dist` / 测试）。
 * @param dir - 目录。
 * @returns 文件绝对路径。
 */
async function sourceFiles(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (["node_modules", "dist", "__tests__", "tests"].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await sourceFiles(path)));
      continue;
    }
    if (entry.name.endsWith(".ts")) found.push(path);
  }
  return found.sort();
}

/** 一棵目录树里最新源文件的 mtime（毫秒）；空目录或读不到时 0。 */
async function latestMtimeOf(dir: string): Promise<number> {
  let latest = 0;
  for (const file of await sourceFiles(dir)) {
    const info = await stat(file).catch(() => undefined);
    if (info !== undefined && info.mtimeMs > latest) latest = info.mtimeMs;
  }
  return latest;
}

/**
 * 声明树镜像比上游源码旧吗——判据只看 mtime：镜像 `src/**` 里最新的文件**早于**上游该包 `src/**`
 * 里最新的源文件，就是旧的。
 *
 * 为什么这条必须有：`git reset --hard` 只写变化的文件，「同步到新版本」因此一定表现为「源码比镜像新」。
 * 少了它，同步后忘了重建声明树时，契约面会**静默**按上一版声明投影，而 endpoint 面走 typert 产物、
 * 反而是新的——症状是上游新增的 `@Remote` 方法只有端点有、契约没有（实测 0.3.0-rc.1 的
 * `cuaAccess/animationsAvailable`：endpoint 多了一行，contract 没动，契约差集红）。
 * @param packageDir - 上游包目录（与 `dtsRoot` 同一套路径基准）。
 * @param dtsRoot - 该包的声明树镜像目录。
 * @returns 镜像旧了则为 `true`。
 */
async function staleDtsMirrorOf(packageDir: string, dtsRoot: string): Promise<boolean> {
  const [mirror, source] = [
    await latestMtimeOf(join(dtsRoot, "src")),
    await latestMtimeOf(join(packageDir, "src")),
  ];
  return source > mirror;
}

/**
 * 解析一个上游包 `src/**` 下的全部源码。
 * @param packageDir - 包目录绝对路径。
 * @returns 解析结果（按路径排序，稳定）。
 */
export async function parsePackage(packageDir: string): Promise<ParsedFile[]> {
  // **优先读 tsc 生成的声明树**（`target/dts`，由 `@local/dts-prepare` 产）：那里的签名是定稿——
  // 可选性、推导出来的返回类型、泛型默认值都已经落下来了，而源码里那些还要推。
  // 上游随源码发的 `src/*.d.ts` 只有一部分包有，而且与源码并存时容易读到两份不一致的声明。
  // 声明树不存在（没跑 `just dts`）时退回上游源码。
  //
  // 镜像根的推导**不认前导斜杠**：包目录用相对路径给进来时（`cli.ts` 里 resolve 之前的那一路），
  // 原来那条带 `/` 前缀的正则不匹配，于是同一份上游在同一台机器上「相对路径读源码、绝对路径读镜像」，
  // 产物随调用形态漂。判据只有一条：路径里出现 `vendor/deepseek-harness/` 就换根。
  const dtsRoot = packageDir.replace(
    /vendor\/deepseek-harness\//u,
    "target/dts/vendor/deepseek-harness/",
  );
  const hasDts = (await readdir(join(dtsRoot, "src")).catch(() => undefined)) !== undefined;
  if (hasDts && (await staleDtsMirrorOf(packageDir, dtsRoot))) {
    throw new Error(
      `声明树比上游源码旧：${dtsRoot} —— 先跑 \`just dts\` 再生成契约（否则契约面按上一版声明静默投影，` +
        "而 endpoint 面走 typert 产物反而是新的，症状是上游新增的 @Remote 方法只有端点有、契约没有）。",
    );
  }
  const files = (await sourceFiles(join(hasDts ? dtsRoot : packageDir, "src"))).sort();
  const parsed: ParsedFile[] = [];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
    parsed.push(parseSync(file, text));
  }
  return parsed;
}
/**
 * 一个上游类是不是 **`abstract`**（契约该逐成员投影）还是**具体类**（该单成员包装）。
 *
 * 判定靠 AST 的 `abstract` 修饰符，**不靠猜名字、不靠跨文件类型**——这是这支判据可靠的原因。
 * @param files - 该包的解析结果。
 * @param className - 类名（`Context` 的类型名）。
 * @returns 是 `abstract class` 则为 `true`；找不到类时 `undefined`。
 */
/**
 * 本包**找不到声明**的父接口名（跨包 `extends` 链上的那一层）。
 *
 * 生成器据此把父接口所在的包也解析进来（见 `membersOf` 的 `externals`）——只在本包找父接口时，
 * `ClientRemote extends TypertClientRemote` 这种面会静默少掉父接口的全部成员。
 * @param files - 本包的解析结果（含父接口已补进来的包）。
 * @param className - 契约名。
 * @returns 缺失的父接口名（去重、稳定顺序）。
 */
export function missingParentsOf(files: readonly ParsedFile[], className: string): string[] {
  const missing = new Set<string>();
  const seen = new Set<string>();
  const visit = (node: Node): void => {
    for (const heritage of fieldNodes(node, "extends")) {
      const parentName = nameOf(fieldNode(heritage, "expression") ?? heritage);
      if (parentName === undefined || seen.has(parentName)) continue;
      seen.add(parentName);
      const parent = classOf(files, parentName);
      if (parent === undefined) {
        missing.add(parentName);
        continue;
      }
      visit(parent);
    }
  };
  for (const each of declarationsOf(files, className)) visit(each);
  return [...missing];
}

export function isAbstractClass(
  files: readonly ParsedFile[],
  className: string,
): boolean | undefined {
  const declaration = classOf(files, className);
  if (declaration === undefined) return undefined;
  return fieldValue(declaration, "abstract") === true;
}
/** 上游那个类型的**形状**（决定契约形态：值令牌还是抽象类）。 */
export type TokenShape = "plain-object" | "face" | "unknown";

/**
 * 上游那个类型的形状是不是 **plain-object**——只有它才准用 `InjectionToken`。
 *
 * 用户的判据（原话）：「只有 plain-object 才准用 `InjectionToken`。上游是类型的，就没有可能用
 * `InjectionToken`。」机械判法（**不能只看成员数是否为 0**——那是把两件事混成一个数）：
 *
 * ```
 * ① `Record<K, V>` / 映射类型（含 `interface X extends Readonly<Record<…>>`）→ plain-object
 * ③ 零成员的 interface / type（`{}`）                                   → **不是** plain-object（空对象类型，不是 plain-object）
 * ④ 有具名成员（数据属性或方法）                                        → **不是** plain-object
 * ```
 *
 * 为什么 ③ 不算：`interface Foo {}` 与 `Record<string, X>` 的成员数都是 0，但前者是空对象类型、
 * 后者是纯数据——用「成员数为 0」当判据会把两者混成一个数。
 * @param files - 该包的解析结果。
 * @param typeName - 类型名。
 * @returns `plain-object` / `face`（任何有形状的面） / `unknown`（找不到声明）。
 */
export function tokenShapeOf(files: readonly ParsedFile[], typeName: string): TokenShape {
  const name = typeName.replace(/[$]/gu, "\\$&");
  // **一个名字可能有多个声明**（模块增补：`declare module './rpc.ts' { interface X { readonly … } }`）。
  // 取第一个会踩到增补那份（只有数据成员）→ 把「有方法的那个」当成 plain-object。实测 `HostConnectionHandle`：
  // `authentication.ts` 的增补只加 `readonly authentication`，真身 `rpc.ts:199` 有 `admit` / `createSharedFetchHandler`。
  // 所以：**任一**声明是 face 就是 face；全都是 plain-object 才算 plain-object。
  let sawPlain = false;
  for (const file of files) {
    const text = file.source;
    // **class** 一律是面（哪怕零成员：`UiResponsiveService extends Service` 就是）。
    if (
      new RegExp(
        "(?:^|\\n)\\s*(?:export\\s+)?(?:declare\\s+)?(?:abstract\\s+)?class\\s+" + name + "\\b",
        "u",
      ).test(text)
    ) {
      return "face";
    }
    const interfaceMatch = new RegExp(
      "(?:^|\\n)\\s*(?:export\\s+)?(?:declare\\s+)?interface\\s+" +
        name +
        "\\b([^{]*)\\{([\\s\\S]*?)\\n\\}",
      "u",
    ).exec(text);
    if (interfaceMatch !== null) {
      const heritage = interfaceMatch[1] ?? "";
      // ① `extends Readonly<Record<…>>` / `extends Record<…>` → 纯数据。
      if (/extends[\s\S]*\bRecord\s*</u.test(heritage)) {
        sawPlain = true;
        continue;
      }
      // **其余 interface 一律是面**：带 `extends`（父接口的成员在别处声明，看不到 ≠ 没有）、
      // 有具名成员、或是空体（`interface Foo {}` 是空对象类型，不是映射）。
      return "face";
    }
    const aliasMatch = new RegExp(
      "(?:^|\\n)\\s*(?:export\\s+)?(?:declare\\s+)?type\\s+" +
        name +
        "\\s*(?:<[^=]*>)?\\s*=\\s*([\\s\\S]*?)(?:\\n|;)",
      "u",
    ).exec(text);
    if (aliasMatch !== null) {
      const body = aliasMatch[1] ?? "";
      // ① `Record<…>` / 映射类型 `{ [K in …]: … }` → 纯数据。
      if (/^\s*Readonly\s*<\s*Record\s*</u.test(body) || /^\s*Record\s*</u.test(body))
        return "plain-object";
      if (/^\s*\{[\s\S]*\b\[\s*[A-Za-z_$][\w$]*\s+in\s/u.test(body)) return "plain-object";
      return "face";
    }
  }
  // **任一 face 早退**；走到这里说明只见过 plain-object（或一个声明都没有）。
  return sawPlain ? "plain-object" : "unknown";
}

/**
 * 上游 `Context` 成员的**原始声明**（细信息：`import` 路径）。
 *
 * 清单里只有「键 → 首个标识符」，对 `inputTriggers: import("./contract.ts").InputTriggerServiceContract`
 * 这种形态不够——它记成 `"import"`。
 * @param files - 该包的解析结果。
 * @returns 键 → 原始声明。
 */
export interface ContextDeclaration {
  readonly key: string;
  /** `import("<路径>")` 的路径（相对**声明所在文件**）。 */
  readonly importPath?: string;
  /**
   * 声明所在文件的绝对路径。
   *
   * **`importPath` 是相对它的**，不是相对包根——实测 `sessions: import("./contract/sessions.ts").ISessions`
   * 里的 `./` 指的是 `src/client/index.ts` 那一层。按包根拼会找不到文件。
   */
  readonly declaredIn?: string;
  /** `import(...)` 里的类型名。 */
  readonly importTypeName?: string;
}

/**
 * 读一个上游包 `Context` 成员的原始声明。
 * @param files - 该包的解析结果。
 * @returns 键 → 原始声明。
 */
export function contextDeclarationsOf(
  files: readonly ParsedFile[],
): Map<string, ContextDeclaration> {
  const out = new Map<string, ContextDeclaration>();
  for (const file of files) {
    walkAll(file.program, (statement) => {
      if (kindOf(statement) !== "TSModuleDeclaration") return;
      const moduleName =
        fieldText(statement, "id", "value") ?? fieldText(statement, "id", "name") ?? "";
      if (moduleName !== "@deepseek-ai/cordis") return;
      const body = fieldNode(statement, "body");
      if (body === undefined || kindOf(body) !== "TSModuleBlock") return;
      for (const nested of fieldNodes(body, "body")) {
        if (kindOf(nested) !== "TSInterfaceDeclaration") continue;
        if (nameOf(fieldNode(nested, "id")) !== "Context") continue;
        for (const member of fieldNodes(nested, "body", "body")) {
          if (kindOf(member) !== "TSPropertySignature") continue;
          const key = nameOf(fieldNode(member, "key"));
          if (key === undefined) continue;
          const annotation = fieldNode(member, "typeAnnotation", "typeAnnotation");
          if (annotation === undefined) continue;
          const kind = kindOf(annotation);
          // `import("./contract.ts").X` —— 拿到路径与类型名。
          // （`typeof <值>` 那种**不在这里判**：它是「值还是类型」的问题，判据在 `generate.ts` 的
          // `upstreamValueOnlyOf` 里——按声明身份判，不按 `Context` 的写法判。）
          if (kind === "TSImportType") {
            // `TSImportType` 的路径字段是 **`source`**（不是 `argument`——那是 `import()` 表达式的）。
            // 实测键：`{ type, source, options, qualifier, typeArguments, start, end }`。
            const importPath = fieldText(annotation, "source", "value");
            const importTypeName = nameOf(fieldNode(annotation, "qualifier"));
            if (importPath !== undefined && importTypeName !== undefined) {
              out.set(key, { key, importPath, importTypeName, declaredIn: file.path });
            }
            continue;
          }
          out.set(key, { key });
        }
      }
    });
  }
  return out;
}
/**
 * 一个名字在**上游源码里的出处**。
 *
 * 为什么不是「说明符」一件：别名 import（`import type { Context as ClientContext } from '@deepseek-ai/cordis'`）
 * 里，签名用的**局部名**与那个包**真正导出的名字**不是一个。只记说明符，就会把局部名当导出名写进产物
 * ——`import type { ClientContext } from "@deepseek-ai/cordis"` 是 TS2305，而报错位置在产物里、离根因很远。
 *
 * 于是口径分两件：**用 `imported` 去那个说明符上找名字，用局部名（表的键）去写签名**。
 * 产物因此写成 `import type { Context as ClientContext } from "@deepseek-ai/cordis"`：名字与语义都对得上。
 */
export interface ImportOrigin {
  /** import 说明符（`@deepseek-ai/cordis` / 本包名 / 上游内部的相对路径）。 */
  readonly specifier: string;
  /** 那个说明符上**真正导出的名字**：别名 import（`X as Y`）时是 `X`，其余情况等于局部名。 */
  readonly imported: string;
}

/**
 * 该包源码里「类型名 → 出处（说明符 + 那里的导出名）」的映射。
 *
 * 用途：events 的签名里出现的类型可能在**别的上游包**（`SessionId` 来自 `dsh-session`，
 * 而事件属于 `dsh-agent-loop`）。只按「都从本包 import」写会得到 TS2614。
 *
 * 口径：
 * - 本包**定义**的名字（`export class` / `interface` / `type X =` / `enum`）→ 包名本身；
 * - 本包**从别处 import** 的（`import type { X } from "spec"`）→ 那个 `spec`；**别名 import 记原名**
 *   （`X as Y` → 键 `Y`、`imported` 是 `X`）；
 * - 本包**从别处 import 后又 re-export** 的 → 那个 `spec`（消费者该从定义处取，不是从转发处）；
 * - 查不到的不入表（调用方会跳过它，让它变成编译错而不是塞错包名）。
 * @param files - 该包的解析结果。
 * @param packageName - 本包名（本包定义的类型用它）。
 * @returns 类型名（局部名）→ 出处。
 */
export function typeOriginsOf(
  files: readonly ParsedFile[],
  packageName: string,
): Map<string, ImportOrigin> {
  const origins = new Map<string, ImportOrigin>();
  // **两趟：先「本地定义 + 转发转出」（兜底），再用 `import` 覆盖（局部名的真实绑定）。**
  //
  // `export type { X } from './rpc.ts'` **不绑定局部名**，同文件的 `import type { X } from 'node:http'`
  // 才决定签名里那个 `X` 指谁。一趟里按语句顺序收，后出现的 `export … from` 会盖掉前面的 `import`
  // ——实测 `dsh-client-connection` 的 `connection/request(request: IncomingMessage, response: ServerResponse)`：
  // `ServerResponse` 被指到上游 RPC 信封的同名接口（`{ type: 'server-response', rpcId, result }`），
  // 而签名要的是 `node:http` 的响应对象。类型上不报错，语义是另一回事——错得看不见。
  //
  // 第一趟只收 export / 本地定义。
  for (const file of files) {
    for (const statement of fieldNodes(file.program, "body")) {
      const kind = kindOf(statement);
      // 本包定义的：`export class/interface/enum` 与 `export type X =`。
      if (kind === "ExportNamedDeclaration") {
        const declaration = fieldNode(statement, "declaration");
        const declaredKind = kindOf(declaration);
        if (
          declaredKind === "ClassDeclaration" ||
          declaredKind === "TSInterfaceDeclaration" ||
          declaredKind === "TSEnumDeclaration" ||
          declaredKind === "TSTypeAliasDeclaration" ||
          declaredKind === "FunctionDeclaration"
        ) {
          const name = nameOf(fieldNode(declaration, "id"));
          if (name !== undefined) origins.set(name, { specifier: packageName, imported: name });
        }
        // `export { X } from "spec"` / `export type { X } from "spec"` —— 转发，取定义处的 spec。
        //
        // 键仍是 `local`（= 源模块里的名字）：转发**不绑定局部名**，而签名里能出现的就是这个名字；
        // `export { X as Y } from "spec"` 的 `Y` 只是对外转出名，本文件的签名用不到它。
        const source = fieldText(statement, "source", "value");
        if (source !== undefined) {
          for (const specifier of fieldNodes(statement, "specifiers")) {
            const local = nameOf(fieldNode(specifier, "local"));
            if (local !== undefined) origins.set(local, { specifier: source, imported: local });
          }
        }
      }
    }
  }
  // 第二趟：`import` 覆盖（`import type { X } from "spec"`）。
  for (const file of files) {
    for (const statement of fieldNodes(file.program, "body")) {
      if (kindOf(statement) !== "ImportDeclaration") continue;
      const source = fieldText(statement, "source", "value");
      if (source === undefined) continue;
      for (const specifier of fieldNodes(statement, "specifiers")) {
        const local = nameOf(fieldNode(specifier, "local"));
        if (local === undefined) continue;
        // **别名 import 的通式**：`import type { Context as ClientContext } from '@deepseek-ai/cordis'`
        // 的局部名是 `ClientContext`（签名里出现的就是它），而那个包导出的是 `Context`。
        // 表按局部名建（签名按它查），出处记**原名**（去那个说明符上找的就是它）。
        const imported = nameOf(fieldNode(specifier, "imported")) ?? local;
        origins.set(local, { specifier: source, imported });
      }
    }
  }
  return origins;
}
