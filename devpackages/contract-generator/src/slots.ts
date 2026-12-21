// **位置事实读取**：从上游源码里读「哪些包声明了插槽位置、每个位置是什么形状」。
//
// 上游的形态是 `declare module "<ui-slots>/client" { interface SlotMap { '<key>': { kind; scope; owner?: T } } }`
// 与同包 `apply` 里 `register({ children })` 的对象字面量。这里只读前者（键与形状）；父子边另读。
//
// owner props 的**出处**也在这里解析（哪个上游包、哪个文件、那个包的 `/client` 转不转出它）：
// 一部分 owner 类型声明在别的包（`MarkdownDelegateFenceInfo` 属 `dsh-client-ui-primitives`），
// 一部分声明在包里却没从 `/client` 转出（`SidebarPanelTrailingOwnerProps` 只在 `contract/slots.ts`）——
// 写死 `<上游>/client` 就是 TS2305/TS2724。
//
// 判据照生成器的判断模型（`GENERATOR_JUDGMENTS.md`）：**判声明不判出现**——只认 AST 里的声明语法，不扫字符串。
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, normalize, posix, relative as relativePathOf } from "node:path";
import { isRecord, parseSync as parseSource, type Node } from "./oxc.ts";

/** 一个 owner props 类型在上游的出处。 */
export interface OwnerDeclaration {
  /** 声明它的上游包名。 */
  readonly upstream: string;
  /** 声明文件（相对该上游包的包根，如 `src/client/contract/slots.ts`）。 */
  readonly file: string;
  /** 那个包的 `/client` 入口转出它吗：是 → 说明符写 `<包>/client`，否 → `<包>/<file>`。 */
  readonly fromClient: boolean;
}

/** 一个位置的事实。 */
export interface SlotFact {
  /** 上游 `SlotMap` 的键。 */
  readonly key: string;
  /** 基数（`single` / `list` / `keyed` / `chain` / `hoc`）。 */
  readonly kind: string;
  /** 数据作用域（`root` / `session-maybe` / `session`）。 */
  readonly scope: string;
  /** owner props 的类型引用（上游源码里写的那个名字）。 */
  readonly ownerType?: string | undefined;
  /** 内联 owner 类型的原文（`{ icon: ContextMenuIcon }` 这种：上游写成字面量而不是具名类型）。 */
  readonly ownerInline?: string | undefined;
  /** 内联 owner 类型里引用的具名类型（渲染时逐个按出处 import）。 */
  readonly ownerInlineRefs?: readonly string[] | undefined;
  /** 内联 owner 引用的类型名 → 出处（读阶段解析）。 */
  readonly ownerInlineDeclarations?: Readonly<Record<string, OwnerDeclaration>> | undefined;
  /** 上游 `inline: true`（内联位置：占位内容直接铺在父的格子里）。 */
  readonly inline?: true | undefined;
  /**
   * owner props 的出处（读阶段解析）：声明在哪个包、哪个文件、`/client` 转不转出。
   *
   * `undefined` = 上游找不到声明（或根本不是可 import 的名字，如泛型 `Record<never, never>`），
   * 渲染时 owner 退回 `object`、不写 import。
   */
  readonly ownerDeclaration?: OwnerDeclaration | undefined;
  /** 它声明的子位置键（来自上游 `register({ children })` 的字面量；按位置键合并，与注册所在包无关）。 */
  readonly children?: readonly string[] | undefined;
  /** 这个位置的条目身份（上游 `register({ name, id | key })` 收集；`list` 的 id / `keyed` 的格）。 */
  readonly entries?: readonly string[] | undefined;
  /** 声明所在文件（相对上游根）。 */
  readonly declaredIn: string;
}

/** 一个上游 `SlotFactoryMap` 的条目（工厂位置：不是普通位置，渲染走 `renderFactorySlot`）。 */
export interface SlotFactoryFact {
  /** 工厂名（`SlotFactoryMap` 的键）。 */
  readonly key: string;
  /** 数据作用域。 */
  readonly scope: string;
  /** 声明所在文件（相对上游根）。 */
  readonly declaredIn: string;
}

/** 一个上游 `LocaleNamespaceMap` 的条目（字典命名空间：键域是字面量 union 或具名类型）。 */
export interface LocaleNamespaceFact {
  /** 命名空间名（`LocaleNamespaceMap` 的键）。 */
  readonly ns: string;
  /** 字面量键域（`'failed' | 'back'` 这种）；具名类型时是 `undefined`。 */
  readonly keys?: readonly string[] | undefined;
  /** 具名类型键域（`DeliverablesKey` 这种）。 */
  readonly typeRef?: string | undefined;
  /** 具名类型的出处（读阶段解析）。 */
  readonly typeDeclaration?: OwnerDeclaration | undefined;
  /** 上游 `locale.register(ns, <dicts>)` 的字典表达式（命名空间不在 `LocaleNamespaceMap` 时也能带上数据）。 */
  readonly dicts?:
    | {
        /** 字典表达式原文（`dictionaries` 或 `{ zh, en }`）。 */
        readonly expr: string;
        /** 表达式里引用的标识符 → 说明符（读阶段解析；找不到出处的不入表）。 */
        readonly imports?: Readonly<Record<string, string>> | undefined;
      }
    | undefined;
  /** 声明所在文件（相对上游根）。 */
  readonly declaredIn: string;
}

/** 一个上游包声明的全部位置。 */
export interface SlotPackageFacts {
  /** 上游包名。 */
  readonly upstream: string;
  /** 上游包相对根目录。 */
  readonly dir: string;
  /** 它声明的位置。 */
  readonly slots: readonly SlotFact[];
  /** 它声明的工厂位置（`SlotFactoryMap`）。 */
  readonly factories: readonly SlotFactoryFact[];
  /** 它声明的字典命名空间（`LocaleNamespaceMap`）。 */
  readonly locales: readonly LocaleNamespaceFact[];
}

/** 槽位接口所在的模块名后缀（上游包名以它结尾）。 */
const SLOTS_MODULE = "dsh-client-ui-slots";

/** 可 import 的类型名（`ns.T` / 泛型这类引用不是）。 */
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/u;

/**
 * 走一遍 AST，对每个节点调一次回调。
 * @param node - 起点。
 * @param visit - 回调。
 */
function walk(node: Node, visit: (node: Node) => void): void {
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) if (isRecord(item)) walk(item, visit);
      continue;
    }
    if (isRecord(value)) walk(value, visit);
  }
}

/** 字段（非字段表给 `undefined`）。 */
function nodeOf(value: unknown): Node | undefined {
  return isRecord(value) ? value : undefined;
}

/**
 * 值里的节点列表（非字段表项丢掉）。
 * @param value - 待判的值。
 * @returns 节点列表。
 */
function listOf(value: unknown): Node[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** 成员名（标识符或字符串字面量）。 */
function nameOfNode(node: Node | undefined): string | undefined {
  if (node === undefined) return undefined;
  const name: unknown = node["name"];
  if (typeof name === "string") return name;
  const value: unknown = nodeOf(node["value"])?.["value"] ?? node["value"];
  return typeof value === "string" ? value : undefined;
}

/** 字面量类型的值（`"single"` 这种）。 */
function literalOf(node: Node | undefined): string | undefined {
  if (node === undefined || node["type"] !== "TSLiteralType") return undefined;
  const value: unknown = nodeOf(node["literal"])?.["value"];
  return typeof value === "string" ? value : undefined;
}

/** 字符串字面量的值（模块来源 `import … from './x.ts'`）。 */
function stringLiteralOf(node: Node | undefined): string | undefined {
  if (node === undefined || node["type"] !== "Literal") return undefined;
  const value: unknown = node["value"];
  return typeof value === "string" ? value : undefined;
}

/**
 * 类型引用的名字（`SidebarOwnerProps` / `ns.T`）。
 *
 * **泛型引用不算名字**：`Record<never, never>` 没有一份 `export interface Record` 声明，
 * 当 owner 类型名 import 就是 TS2305；它（与内联字面量一样）退回 `undefined`，渲染落 `object`。
 * @param node - 类型节点。
 * @returns 类型名；不是可引用的具名类型时 `undefined`。
 */
function typeRefOf(node: Node | undefined): string | undefined {
  if (node === undefined) return undefined;
  if (node["type"] === "TSTypeReference") {
    if (node["typeArguments"] !== undefined && node["typeArguments"] !== null) return undefined;
    const typeName = nodeOf(node["typeName"]);
    const left = typeName === undefined ? undefined : typeRefOf(typeName);
    if (left !== undefined) return left;
    return nameOfNode(typeName);
  }
  if (node["type"] === "TSQualifiedName") {
    const left = nameOfNode(nodeOf(node["left"]));
    const right = nameOfNode(nodeOf(node["right"]));
    return left !== undefined && right !== undefined ? `${left}.${right}` : (right ?? left);
  }
  if (node["type"] === "Identifier" || node["type"] === "TSStringKeyword") return nameOfNode(node);
  return undefined;
}

/**
 * 读一个文件里声明的插槽位置。
 * @param source - 源码。
 * @param path - 文件路径（诊断用）。
 * @returns 位置事实。
 */
export function slotFactsOfFile(source: string, path: string): SlotFact[] {
  const facts: SlotFact[] = [];
  walk(parseSource(path, source).program, (node) => {
    if (node["type"] !== "TSModuleDeclaration") return;
    const moduleName = nameOfNode(nodeOf(node["id"]));
    if (moduleName === undefined || !moduleName.includes(SLOTS_MODULE)) return;
    walk(node, (inner) => {
      if (inner["type"] !== "TSInterfaceDeclaration") return;
      if (nameOfNode(nodeOf(inner["id"])) !== "SlotMap") return;
      const body = nodeOf(inner["body"]);
      const members: unknown = body?.["body"];
      if (!Array.isArray(members)) return;
      for (const member of members) {
        const property = nodeOf(member);
        if (property === undefined || property["type"] !== "TSPropertySignature") continue;
        const key = nameOfNode(nodeOf(property["key"]));
        const value = nodeOf(nodeOf(property["typeAnnotation"])?.["typeAnnotation"]);
        if (key === undefined || value === undefined || value["type"] !== "TSTypeLiteral") continue;
        const shape: Record<string, Node> = {};
        const shapeMembers: unknown = value["members"];
        if (!Array.isArray(shapeMembers)) continue;
        for (const item of shapeMembers) {
          const entry = nodeOf(item);
          const name = entry === undefined ? undefined : nameOfNode(nodeOf(entry["key"]));
          const type = nodeOf(nodeOf(entry?.["typeAnnotation"])?.["typeAnnotation"]);
          if (name !== undefined && type !== undefined) shape[name] = type;
        }
        const kind = literalOf(shape["kind"]);
        const scope = literalOf(shape["scope"]);
        if (kind === undefined || scope === undefined) continue;
        const ownerNode = shape["owner"];
        const ownerType = typeRefOf(ownerNode);
        const inlineOwner = ownerNode?.["type"] === "TSTypeLiteral" ? ownerNode : undefined;
        facts.push({
          key,
          kind,
          scope,
          ownerType,
          ...(inlineOwner === undefined
            ? {}
            : {
                ownerInline: source.slice(Number(inlineOwner["start"]), Number(inlineOwner["end"])),
                ownerInlineRefs: typeRefsIn(inlineOwner),
              }),
          ...(shape["inline"]?.["type"] === "TSLiteralType" &&
          nodeOf(shape["inline"]?.["literal"])?.["value"] === true
            ? { inline: true as const }
            : {}),
          declaredIn: path,
        });
      }
    });
  });
  return facts;
}

/**
 * 类型节点里引用的具名类型（`TSTypeReference` 的名字；泛型引用不算）。
 * @param node - 类型节点。
 * @returns 名字列表（去重、排序）。
 */
function typeRefsIn(node: Node): string[] {
  const names = new Set<string>();
  walk(node, (inner) => {
    if (inner["type"] !== "TSTypeReference") return;
    const name = typeRefOf(inner);
    if (name !== undefined) names.add(name);
  });
  return [...names].sort();
}

/**
 * 一个文件里 `LocaleNamespaceMap` 的条目（字典命名空间：键域是字面量 union 或具名类型）。
 * @param source - 源码。
 * @param path - 文件路径。
 * @returns 字典命名空间事实。
 */
export function localeNamespaceFactsOfFile(source: string, path: string): LocaleNamespaceFact[] {
  const facts: LocaleNamespaceFact[] = [];
  walk(parseSource(path, source).program, (node) => {
    if (node["type"] !== "TSModuleDeclaration") return;
    const moduleName = nameOfNode(nodeOf(node["id"]));
    if (moduleName === undefined || !moduleName.includes(SLOTS_MODULE)) return;
    walk(node, (inner) => {
      if (inner["type"] !== "TSInterfaceDeclaration") return;
      if (nameOfNode(nodeOf(inner["id"])) !== "LocaleNamespaceMap") return;
      const bodyNode = nodeOf(inner["body"]);
      for (const member of listOf(bodyNode?.["body"])) {
        if (member["type"] !== "TSPropertySignature") continue;
        const ns = nameOfNode(nodeOf(member["key"]));
        const value = nodeOf(nodeOf(member["typeAnnotation"])?.["typeAnnotation"]);
        if (ns === undefined || value === undefined) continue;
        const typeRef = typeRefOf(value);
        if (typeRef !== undefined) {
          facts.push({ ns, typeRef, declaredIn: path });
          continue;
        }
        const literalKeys: string[] = [];
        if (value["type"] === "TSUnionType") {
          for (const item of listOf(value["types"])) {
            const literal = literalOf(item);
            if (literal !== undefined) literalKeys.push(literal);
          }
        } else {
          const literal = literalOf(value);
          if (literal !== undefined) literalKeys.push(literal);
        }
        if (literalKeys.length > 0) facts.push({ ns, keys: literalKeys, declaredIn: path });
      }
    });
  });
  return facts;
}

/**
 * 一个文件顶层 import 的「本地名 → 说明符」（相对来源改写成上游包的 `src` 子路径）。
 * @param source - 文件源码。
 * @param fileRelative - 该文件相对上游包根的路径（`src/client/index.ts`）。
 * @param upstream - 上游包名。
 * @returns 本地名 → 说明符。
 */
function importSpecifiersOf(
  source: string,
  fileRelative: string,
  upstream: string,
): Map<string, string> {
  const out = new Map<string, string>();
  walk(parseSource(fileRelative, source).program, (node) => {
    if (node["type"] !== "ImportDeclaration") return;
    const raw = stringLiteralOf(nodeOf(node["source"]));
    if (raw === undefined) return;
    const specifier = raw.startsWith(".")
      ? `${upstream}/${posix.normalize(posix.join(posix.dirname(fileRelative), raw))}`
      : raw;
    for (const spec of listOf(node["specifiers"])) {
      const local = nameOfNode(nodeOf(spec["local"]));
      if (local !== undefined) out.set(local, specifier);
    }
  });
  return out;
}

/**
 * 一个文件里 `locale.register('<ns>', …)` 用到的命名空间（补 `LocaleNamespaceMap` 没声明的那些）。
 *
 * 上游有些包（ui-file-drag）只在 `apply` 里注册字典，没有在 `LocaleNamespaceMap` 里声明键域。
 * 命名空间名与注册处一致，键域缺省（渲染落 `string`）。
 * @param source - 源码。
 * @param path - 文件路径。
 * @returns 字典命名空间事实（只有 ns）。
 */
export function localeRegisterNamespacesOfFile(
  source: string,
  path: string,
): LocaleNamespaceFact[] {
  const facts: LocaleNamespaceFact[] = [];
  if (!source.includes("locale.register")) return facts;
  const program = parseSource(path, source).program;
  // 同文件顶层 `const NS = "<字面量>"` 的表：上游常把命名空间写成常量（`locale.register(NS, …)`）。
  const stringConstants = new Map<string, string>();
  for (const statement of Array.isArray(program["body"]) ? program["body"] : []) {
    const node = nodeOf(statement);
    if (node === undefined) continue;
    const declaration = node["type"] === "VariableDeclaration" ? node : nodeOf(node["declaration"]);
    if (declaration === undefined || declaration["type"] !== "VariableDeclaration") continue;
    for (const declarator of listOf(declaration["declarations"])) {
      const name = nameOfNode(nodeOf(declarator["id"]));
      const value = stringLiteralOf(unwrappedOf(nodeOf(declarator["init"])));
      if (name !== undefined && value !== undefined) stringConstants.set(name, value);
    }
  }
  walk(program, (node) => {
    if (node["type"] !== "CallExpression") return;
    const callee = nodeOf(node["callee"]);
    if (callee?.["type"] !== "MemberExpression") return;
    if (nameOfNode(nodeOf(callee["property"])) !== "register") return;
    const object = nodeOf(callee["object"]);
    if (object?.["type"] !== "MemberExpression") return;
    if (nameOfNode(nodeOf(object["property"])) !== "locale") return;
    const args: unknown = node["arguments"];
    const list = Array.isArray(args) ? args : [];
    const nsNode = nodeOf(list[0]);
    const ns = stringLiteralOf(nsNode) ?? stringConstants.get(nameOfNode(nsNode) ?? "");
    if (ns === undefined) return;
    const dictNode = nodeOf(list[1]);
    let dicts: LocaleNamespaceFact["dicts"];
    if (dictNode !== undefined) {
      const start = dictNode["start"];
      const end = dictNode["end"];
      if (typeof start === "number" && typeof end === "number") {
        const refs = new Set<string>();
        walk(dictNode, (inner) => {
          if (inner["type"] !== "Identifier") return;
          const name = nameOfNode(inner);
          if (name !== undefined) refs.add(name);
        });
        dicts = { expr: source.slice(start, end).trim(), imports: {} };
        // refs 交给读阶段解析说明符（这里只放占位，见 readSlotFacts 的补全）。
        dicts = {
          ...dicts,
          ...(refs.size > 0 ? { imports: Object.fromEntries([...refs].map((r) => [r, ""])) } : {}),
        };
      }
    }
    facts.push({ ns, ...(dicts === undefined ? {} : { dicts }), declaredIn: path });
  });
  return facts;
}

/**
 * 一个文件里 `SlotFactoryMap` 的条目（工厂位置）。
 * @param source - 源码。
 * @param path - 文件路径。
 * @returns 工厂事实。
 */
export function slotFactoryFactsOfFile(source: string, path: string): SlotFactoryFact[] {
  const facts: SlotFactoryFact[] = [];
  walk(parseSource(path, source).program, (node) => {
    if (node["type"] !== "TSModuleDeclaration") return;
    const moduleName = nameOfNode(nodeOf(node["id"]));
    if (moduleName === undefined || !moduleName.includes(SLOTS_MODULE)) return;
    walk(node, (inner) => {
      if (inner["type"] !== "TSInterfaceDeclaration") return;
      if (nameOfNode(nodeOf(inner["id"])) !== "SlotFactoryMap") return;
      const bodyNode = nodeOf(inner["body"]);
      for (const member of listOf(bodyNode?.["body"])) {
        if (member["type"] !== "TSPropertySignature") continue;
        const key = nameOfNode(nodeOf(member["key"]));
        const value = nodeOf(nodeOf(member["typeAnnotation"])?.["typeAnnotation"]);
        if (key === undefined || value === undefined || value["type"] !== "TSTypeLiteral") continue;
        let scope = "root";
        for (const item of listOf(nodeOf(value["members"]))) {
          if (item["type"] !== "TSPropertySignature") continue;
          const name = nameOfNode(nodeOf(item["key"]));
          if (name !== "scope") continue;
          const type = nodeOf(nodeOf(item["typeAnnotation"])?.["typeAnnotation"]);
          const literal = literalOf(type);
          if (literal !== undefined) scope = literal;
        }
        facts.push({ key, scope, declaredIn: path });
      }
    });
  });
  return facts;
}

/** 去掉表达式的类型包装（`as const` / `satisfies` / 括号）。 */
function unwrappedOf(node: Node | undefined): Node | undefined {
  let current = node;
  while (current !== undefined) {
    const type = current["type"];
    if (
      type !== "TSAsExpression" &&
      type !== "TSSatisfiesExpression" &&
      type !== "ParenthesizedExpression"
    )
      return current;
    current = nodeOf(current["expression"]);
  }
  return undefined;
}

/** 对象字面量里的具名属性值（只认普通属性；计算属性与 spread 不看）。 */
function memberValueOf(object: Node, name: string): Node | undefined {
  for (const item of listOf(object["properties"])) {
    if (item["type"] !== "Property") continue;
    if (nameOfNode(nodeOf(item["key"])) === name) return nodeOf(item["value"]);
  }
  return undefined;
}

/**
 * 一个文件里的 `const X = { … }` 常量对象（剥类型包装；同名两处记 `null`，按解析不出处理）。
 * @param source - 源码。
 * @param path - 文件路径。
 * @returns 名字 → 对象字面量。
 */
function objectConstantsOf(source: string, path: string): Map<string, Node | null> {
  const constants = new Map<string, Node | null>();
  walk(parseSource(path, source).program, (node) => {
    if (node["type"] !== "VariableDeclaration") return;
    for (const item of listOf(node["declarations"])) {
      const name = nameOfNode(nodeOf(item["id"]));
      if (name === undefined) continue;
      const init = unwrappedOf(nodeOf(item["init"]));
      if (init === undefined || init["type"] !== "ObjectExpression") continue;
      constants.set(name, constants.has(name) ? null : init);
    }
  });
  return constants;
}

/**
 * 对象字面量的键（展开 spread 引用的常量；`seen` 防环）。
 * @param node - 对象字面量。
 * @param resolve - 常量名 → 对象字面量。
 * @param seen - 正在展开的常量名。
 * @returns 键列表；有静态解析不了的成员时 `undefined`。
 */
function objectKeysOf(
  node: Node,
  resolve: (name: string) => Node | null | undefined,
  seen: Set<string> = new Set(),
): string[] | undefined {
  const keys: string[] = [];
  for (const property of listOf(node["properties"])) {
    if (property["type"] === "SpreadElement") {
      const argument = nodeOf(property["argument"]);
      const name = argument?.["type"] === "Identifier" ? nameOfNode(argument) : undefined;
      if (name === undefined || seen.has(name)) return undefined;
      const target = unwrappedOf(resolve(name) ?? undefined);
      if (target === undefined || target["type"] !== "ObjectExpression") return undefined;
      seen.add(name);
      const nested = objectKeysOf(target, resolve, seen);
      if (nested === undefined) return undefined;
      keys.push(...nested);
      continue;
    }
    if (property["type"] !== "Property") return undefined;
    const key = nameOfNode(nodeOf(property["key"]));
    if (key === undefined) return undefined;
    keys.push(key);
  }
  return keys;
}

/**
 * 读一个上游包 `register({ name, children })` 的父子边。
 *
 * `children` 只认对象字面量与可解析的常量引用（`inputBarChildren` 那种 `const` + spread）；
 * 解析不出就抛错——静默跳过会让父位置的子表少一格。`registerFactory` 的 `children` 不读：
 * Factory 不产位置定义（设计《slot 定义从上游投影》的「风险、已知限制与未决问题」）。
 * @param files - 该包 `src` 下的全部 TS 源文件。
 * @returns 父位置键 → 子位置键（排序去重）。
 */
async function slotEdgesOfPackage(files: readonly string[]): Promise<{
  readonly children: Map<string, readonly string[]>;
  readonly entries: Map<string, readonly string[]>;
}> {
  const texts = new Map<string, string>();
  for (const file of files) texts.set(file, await readFile(file, "utf8"));
  const constantsByFile = new Map<string, Map<string, Node | null>>();
  for (const [file, text] of texts) {
    if (text.includes("= {")) constantsByFile.set(file, objectConstantsOf(text, file));
  }
  const edges = new Map<string, string[]>();
  const entriesByKey = new Map<string, string[]>();
  for (const [file, text] of texts) {
    // 既读 children 边也读条目身份（`register({ name, id | key })`）：所有含 register 的文件都要看。
    if (!text.includes("register")) continue;
    const local = constantsByFile.get(file);
    const resolve = (name: string): Node | null | undefined => {
      const own = local?.get(name);
      if (own !== undefined) return own;
      let found: Node | null | undefined;
      for (const [otherFile, table] of constantsByFile) {
        if (otherFile === file || !table.has(name)) continue;
        if (found !== undefined) return null;
        found = table.get(name);
      }
      return found;
    };
    walk(parseSource(file, text).program, (node) => {
      if (node["type"] !== "CallExpression") return;
      const callee = nodeOf(node["callee"]);
      if (callee?.["type"] !== "MemberExpression") return;
      if (nameOfNode(nodeOf(callee["property"])) !== "register") return;
      const args: unknown = node["arguments"];
      const options = unwrappedOf(nodeOf(Array.isArray(args) ? args[0] : undefined));
      if (options === undefined || options["type"] !== "ObjectExpression") return;
      const parent = stringLiteralOf(memberValueOf(options, "name"));
      // 条目身份：`id`（list / hoc）或 `key`（keyed）的字符串字面量。
      const entryId =
        stringLiteralOf(memberValueOf(options, "id")) ??
        stringLiteralOf(memberValueOf(options, "key"));
      if (parent !== undefined && entryId !== undefined)
        entriesByKey.set(parent, [...new Set([...(entriesByKey.get(parent) ?? []), entryId])]);
      const childrenNode = unwrappedOf(memberValueOf(options, "children"));
      if (childrenNode === undefined) return;
      if (parent === undefined)
        throw new Error(
          `[slots] ${file}: register 的 name 不是字符串字面量，读不出它声明的 children`,
        );
      const resolved =
        childrenNode["type"] === "Identifier"
          ? unwrappedOf(resolve(nameOfNode(childrenNode) ?? "") ?? undefined)
          : childrenNode;
      if (resolved === undefined || resolved["type"] !== "ObjectExpression")
        throw new Error(
          `[slots] ${file}: register(${parent}) 的 children 静态解析不出（写成变量或表达式）`,
        );
      const keys = objectKeysOf(resolved, resolve);
      if (keys === undefined)
        throw new Error(`[slots] ${file}: register(${parent}) 的 children 里有静态解析不了的成员`);
      edges.set(parent, [...new Set([...(edges.get(parent) ?? []), ...keys])]);
    });
  }
  const sorted = new Map<string, readonly string[]>();
  for (const [parent, children] of edges) sorted.set(parent, [...children].sort());
  const sortedEntries = new Map<string, readonly string[]>();
  for (const [key, values] of entriesByKey) sortedEntries.set(key, [...values].sort());
  return { children: sorted, entries: sortedEntries };
}

/** 递归列一个目录下的 TS 源文件（跳过 tests）。 */
async function sourceFilesOf(root: string): Promise<string[]> {
  const found: string[] = [];
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "tests" || entry.name === "node_modules") continue;
      found.push(...(await sourceFilesOf(full)));
      continue;
    }
    if (/\.[tj]sx?$/u.test(entry.name)) found.push(full);
  }
  return found;
}

/**
 * 一份源码顶层声明的类型名（`export interface X` / `export type X`，AST 判）。
 * @param source - 源码。
 * @param path - 文件路径（解析报错用）。
 * @returns 名字集合。
 */
function exportedTypeNamesOf(source: string, path: string): Set<string> {
  const names = new Set<string>();
  const body: unknown = parseSource(path, source).program["body"];
  if (!Array.isArray(body)) return names;
  for (const statement of body) {
    const node = nodeOf(statement);
    if (node === undefined || node["type"] !== "ExportNamedDeclaration") continue;
    const declaration = nodeOf(node["declaration"]);
    if (declaration === undefined) continue;
    const kind = declaration["type"];
    // `class` / `enum` 也是可引用的具名类型（`export class PendingQuestion` 那种内联 owner 引用，
    // 只认 interface / type 会让它无出处、生成的泛型里出现裸名字）。
    if (
      kind !== "TSInterfaceDeclaration" &&
      kind !== "TSTypeAliasDeclaration" &&
      kind !== "ClassDeclaration" &&
      kind !== "TSEnumDeclaration"
    )
      continue;
    const name = nameOfNode(nodeOf(declaration["id"]));
    if (name !== undefined) names.add(name);
  }
  return names;
}

/** 一份模块的导出形状（只取判「入口有没有转出某个名字」要的那几格）。 */
interface ModuleExports {
  /** 本文件直接声明的导出名（`export interface|type|class|const …`）。 */
  readonly declared: Set<string>;
  /** 不带来源的 `export { X }`（X 是本文件声明的或 import 进来的）。 */
  readonly local: Set<string>;
  /** 带来源的具名转出（`export { X } from …`）。 */
  readonly named: Set<string>;
  /** `export * from './x.ts'` 的相对来源（要顺着往下找）。 */
  readonly wildcards: readonly string[];
}

/**
 * 读一份模块的导出形状（顶层 `export` 语句，AST 判）。
 * @param source - 源码。
 * @param path - 文件路径（解析报错用）。
 * @returns 导出形状。
 */
function moduleExportsOf(source: string, path: string): ModuleExports {
  const declared = new Set<string>();
  const local = new Set<string>();
  const named = new Set<string>();
  const wildcards: string[] = [];
  const body: unknown = parseSource(path, source).program["body"];
  if (!Array.isArray(body)) return { declared, local, named, wildcards };
  for (const statement of body) {
    const node = nodeOf(statement);
    if (node === undefined) continue;
    if (node["type"] === "ExportAllDeclaration") {
      const from = stringLiteralOf(nodeOf(node["source"]));
      if (from !== undefined && from.startsWith(".")) wildcards.push(from);
      continue;
    }
    if (node["type"] !== "ExportNamedDeclaration") continue;
    const declaration = nodeOf(node["declaration"]);
    if (declaration !== undefined) {
      const name = nameOfNode(nodeOf(declaration["id"]));
      if (name !== undefined) declared.add(name);
      for (const declarator of listOf(declaration["declarations"])) {
        const bound = nameOfNode(nodeOf(declarator["id"]));
        if (bound !== undefined) declared.add(bound);
      }
      continue;
    }
    const from = stringLiteralOf(nodeOf(node["source"]));
    for (const item of listOf(node["specifiers"])) {
      const specifier = nodeOf(item);
      if (specifier === undefined) continue;
      const exported =
        nameOfNode(nodeOf(specifier["exported"])) ?? nameOfNode(nodeOf(specifier["local"]));
      if (exported === undefined) continue;
      if (from === undefined) local.add(exported);
      else named.add(exported);
    }
  }
  return { declared, local, named, wildcards };
}

/**
 * 包 `exports` 表里的 `./client` 入口（相对包根）。
 * @param exportsTable - 该包 `package.json` 的 `exports`。
 * @returns 入口文件；没有这一面时 `undefined`。
 */
function clientEntryOf(exportsTable: object): string | undefined {
  const value: unknown = Reflect.get(exportsTable, "./client");
  if (typeof value === "string") return value;
  if (!isRecord(value)) return undefined;
  for (const key of ["types", "import", "default"]) {
    const candidate: unknown = value[key];
    if (typeof candidate === "string") return candidate;
  }
  return undefined;
}

/**
 * 一个上游包的 `/client` 入口转出这个类型吗（具名转出 / `export { X }` / `export *` 链）。
 * @param upstreamRoot - 上游根。
 * @param dir - 包目录（相对上游根）。
 * @param typeName - 类型名。
 * @param textOf - 文件文本读取（带缓存）。
 * @returns 转出则 true。
 */
async function clientExportsOf(
  upstreamRoot: string,
  dir: string,
  typeName: string,
  textOf: (file: string) => Promise<string | undefined>,
): Promise<boolean> {
  const packageJsonText = await textOf(join(upstreamRoot, dir, "package.json"));
  if (packageJsonText === undefined) return false;
  const parsed: unknown = JSON.parse(packageJsonText);
  const exportsTable: unknown =
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "exports") : undefined;
  if (typeof exportsTable !== "object" || exportsTable === null) return false;
  const entry = clientEntryOf(exportsTable);
  if (entry === undefined) return false;
  const seen = new Set<string>();
  const walkFile = async (relative: string): Promise<boolean> => {
    const normalized = normalize(relative).replace(/^\.\//u, "");
    if (seen.has(normalized)) return false;
    seen.add(normalized);
    const absolute = join(upstreamRoot, dir, normalized);
    const text = await textOf(absolute);
    if (text === undefined) return false;
    const shape = moduleExportsOf(text, absolute);
    if (shape.declared.has(typeName) || shape.local.has(typeName)) return true;
    if (shape.named.has(typeName)) return true;
    for (const from of shape.wildcards) {
      if (await walkFile(join(dirname(normalized), from))) return true;
    }
    return false;
  };
  return walkFile(entry);
}

/**
 * owner props 类型的出处解析器。
 *
 * 搜索顺序：**先声明这个位置的包，再清单里其它已安装包**（`MarkdownDelegateFenceInfo` 只在
 * `dsh-client-ui-primitives` 里）。判据是 AST 的顶层 `export interface|type <名字>`：
 * 所以泛型（`Record<never, never>`）与内联类型找不到——它们**不该**被当类型名 import。
 * @param upstreamRoot - 上游根。
 * @param packages - 搜索池：上游包名 → 目录。
 * @returns (声明该位置的包, 类型名) → 出处；解析不到 `undefined`。
 */
function ownerResolverOf(
  upstreamRoot: string,
  packages: Readonly<Record<string, string | null>>,
): (home: string, typeName: string) => Promise<OwnerDeclaration | undefined> {
  const texts = new Map<string, Promise<string | undefined>>();
  const listings = new Map<string, Promise<readonly string[]>>();
  const homeHits = new Map<string, Promise<string | undefined>>();
  const anywhereHits = new Map<
    string,
    { upstream: string; dir: string; file: string } | undefined
  >();
  const clientFlags = new Map<string, Promise<boolean>>();
  const resolved = new Map<string, OwnerDeclaration | undefined>();
  const pool = Object.entries(packages)
    .filter((pair): pair is [string, string] => typeof pair[1] === "string")
    .sort(([left], [right]) => left.localeCompare(right));
  const textOf = (file: string): Promise<string | undefined> => {
    let cached = texts.get(file);
    if (cached === undefined) {
      cached = readFile(file, "utf8").catch(() => undefined);
      texts.set(file, cached);
    }
    return cached;
  };
  const filesOf = (dir: string): Promise<readonly string[]> => {
    let cached = listings.get(dir);
    if (cached === undefined) {
      cached = sourceFilesOf(join(upstreamRoot, dir, "src")).catch(() => [] as string[]);
      listings.set(dir, cached);
    }
    return cached;
  };
  const declarationIn = async (dir: string, typeName: string): Promise<string | undefined> => {
    // 文本快筛（命中才解析 AST）：绝大多数文件连这行都不匹配，省掉整棵树的解析。
    const hint = new RegExp(
      "export\\s+(?:declare\\s+)?(?:abstract\\s+)?(?:interface|type|class|enum)\\s+" +
        typeName +
        "(?:\\s|[<{=]|$)",
      "mu",
    );
    for (const file of await filesOf(dir)) {
      if (file.endsWith(".d.ts")) continue;
      const text = await textOf(file);
      if (text === undefined || !hint.test(text)) continue;
      if (!exportedTypeNamesOf(text, file).has(typeName)) continue;
      return relativePathOf(join(upstreamRoot, dir), file);
    }
    return undefined;
  };
  const fromClientOf = (upstream: string, dir: string, typeName: string): Promise<boolean> => {
    const key = upstream + "\u0000" + typeName;
    let cached = clientFlags.get(key);
    if (cached === undefined) {
      cached = clientExportsOf(upstreamRoot, dir, typeName, textOf);
      clientFlags.set(key, cached);
    }
    return cached;
  };
  const resolve = async (home: string, typeName: string): Promise<OwnerDeclaration | undefined> => {
    if (!IDENTIFIER.test(typeName)) return undefined;
    const key = home + "\u0000" + typeName;
    if (resolved.has(key)) return resolved.get(key);
    const homeDir = packages[home];
    let hit = homeHits.get(key);
    if (hit === undefined) {
      hit = (async () =>
        typeof homeDir === "string" ? await declarationIn(homeDir, typeName) : undefined)();
      homeHits.set(key, hit);
    }
    const homeFile = await hit;
    let place: { upstream: string; dir: string; file: string } | undefined;
    if (homeFile !== undefined && typeof homeDir === "string") {
      place = { upstream: home, dir: homeDir, file: homeFile };
    } else {
      if (!anywhereHits.has(typeName)) {
        let found: { upstream: string; dir: string; file: string } | undefined;
        for (const [upstream, dir] of pool) {
          if (upstream === home) continue;
          const file = await declarationIn(dir, typeName);
          if (file === undefined) continue;
          found = { upstream, dir, file };
          break;
        }
        anywhereHits.set(typeName, found);
      }
      place = anywhereHits.get(typeName);
    }
    const declaration =
      place === undefined
        ? undefined
        : {
            upstream: place.upstream,
            file: place.file,
            fromClient: await fromClientOf(place.upstream, place.dir, typeName),
          };
    resolved.set(key, declaration);
    return declaration;
  };
  return resolve;
}

/**
 * 读上游全部包里的插槽位置。
 * @param upstreamRoot - 上游根目录。
 * @param packages - 上游包名 → 目录（`package-exports.json` 的 `dir`）：声明位置的包。
 * @param searchPool - owner 类型的跨包搜索池（清单里其它已安装包）；缺省与 `packages` 同。
 * @returns 声明过位置的包（按包名排序）。
 */
export async function readSlotFacts(
  upstreamRoot: string,
  packages: Readonly<Record<string, string | null>>,
  searchPool: Readonly<Record<string, string | null>> = packages,
): Promise<SlotPackageFacts[]> {
  const collected: {
    upstream: string;
    dir: string;
    slots: SlotFact[];
    factories: SlotFactoryFact[];
    locales: LocaleNamespaceFact[];
  }[] = [];
  // **同一个键只能有一处声明**：上游运行期撞键直接抛 `already declared`，生成器在建表这里就红——
  // 两个包产出的位置类各自在一个文件里，撞键不会编译报错，只会在运行期静默错位。
  const declared = new Map<string, string>();
  // 父子边（`register({ children })`）：跨包合并，键的校验等全部 SlotMap 读完再做。
  const childrenOf = new Map<string, string[]>();
  // 条目身份（`register({ name, id | key })`）：跨包收集（同一个位置可能多处注册）。
  const entriesByKey = new Map<string, string[]>();
  const parentOf = new Map<string, string>();
  for (const [upstream, dir] of Object.entries(packages).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    if (typeof dir !== "string") continue;
    const sourceRoot = join(upstreamRoot, dir, "src");
    let files: string[];
    try {
      files = await sourceFilesOf(sourceRoot);
    } catch {
      continue;
    }
    // 父子边：`register({ name, children })` 的字面量（一个子位置只许有一个父，上游运行期同样抛）。
    const edgesOfPackage = await slotEdgesOfPackage(files);
    for (const [key, values] of edgesOfPackage.entries) {
      entriesByKey.set(key, [...new Set([...(entriesByKey.get(key) ?? []), ...values])]);
    }
    for (const [parent, children] of edgesOfPackage.children) {
      for (const child of children) {
        const previousParent = parentOf.get(child);
        if (previousParent !== undefined && previousParent !== parent)
          throw new Error(
            `[slots] 位置键 ${child} 同时被 ${previousParent} 与 ${parent} 声明为子位置（上游只允许一个声明者）`,
          );
        parentOf.set(child, parent);
      }
      childrenOf.set(parent, [...new Set([...(childrenOf.get(parent) ?? []), ...children])].sort());
    }
    const slots: SlotFact[] = [];
    const factories: SlotFactoryFact[] = [];
    const locales: LocaleNamespaceFact[] = [];
    for (const file of files) {
      const source = await readFile(file, "utf8");
      const relative = relativePathOf(upstreamRoot, file);
      if (source.includes("SlotMap"))
        for (const fact of slotFactsOfFile(source, relative)) slots.push(fact);
      if (source.includes("SlotFactoryMap"))
        for (const fact of slotFactoryFactsOfFile(source, relative)) factories.push(fact);
      if (source.includes("LocaleNamespaceMap"))
        for (const fact of localeNamespaceFactsOfFile(source, relative)) locales.push(fact);
      if (source.includes("locale.register"))
        for (const fact of localeRegisterNamespacesOfFile(source, relative)) locales.push(fact);
    }
    // 字典数据的 import 出处：从该包的 `src/client/index.ts` import 表解析（表达式里的标识符在哪儿）。
    if (locales.some((item) => item.dicts !== undefined)) {
      const indexSource = await readFile(
        join(upstreamRoot, dir, "src/client/index.ts"),
        "utf8",
      ).catch(() => undefined);
      const table =
        indexSource === undefined
          ? new Map<string, string>()
          : importSpecifiersOf(indexSource, "src/client/index.ts", upstream);
      for (let index = 0; index < locales.length; index += 1) {
        const locale = locales[index];
        if (locale?.dicts === undefined) continue;
        const imports: Record<string, string> = {};
        for (const ref of Object.keys(locale.dicts.imports ?? {})) {
          const specifier = table.get(ref);
          if (specifier !== undefined) imports[ref] = specifier;
        }
        locales[index] = {
          ...locale,
          dicts: {
            expr: locale.dicts.expr,
            ...(Object.keys(imports).length === 0 ? {} : { imports }),
          },
        };
      }
    }
    for (const factory of factories) {
      const place = upstream + "#" + factory.declaredIn;
      const previous = declared.get(factory.key);
      if (previous !== undefined)
        throw new Error(`[slots] 位置键 ${factory.key} 重复声明：${previous} 与 ${place}`);
      declared.set(factory.key, place);
    }
    for (const fact of slots) {
      const place = upstream + "#" + fact.declaredIn;
      const previous = declared.get(fact.key);
      if (previous !== undefined)
        throw new Error(`[slots] 位置键 ${fact.key} 重复声明：${previous} 与 ${place}`);
      declared.set(fact.key, place);
    }
    if (slots.length > 0 || factories.length > 0 || locales.length > 0)
      collected.push({ upstream, dir, slots, factories, locales });
  }
  // 父子边在**全部 SlotMap 读完**之后校验：子位置可以声明在别的包（`root` 的子表跨多个上游包）。
  for (const [parent, children] of childrenOf) {
    if (!declared.has(parent))
      throw new Error(
        `[slots] register 的 name ${parent} 不在任何上游 SlotMap 声明里（Factory 的 children 本轮不投影）`,
      );
    for (const child of children)
      if (!declared.has(child))
        throw new Error(`[slots] ${parent} 的 children 里 ${child} 不在任何上游 SlotMap 声明里`);
  }
  // owner props 的出处：声明在哪个包、哪个文件、`/client` 转不转出（找不到就不写——渲染落 `object`）。
  const resolveOwner = ownerResolverOf(upstreamRoot, searchPool);
  const result: SlotPackageFacts[] = [];
  for (const item of collected) {
    const slots: SlotFact[] = [];
    for (const fact of item.slots) {
      const children = childrenOf.get(fact.key);
      const withChildren: SlotFact =
        children === undefined || children.length === 0 ? fact : { ...fact, children };
      const declaration =
        withChildren.ownerType === undefined
          ? undefined
          : await resolveOwner(item.upstream, withChildren.ownerType);
      // 内联 owner 里引用的具名类型：逐个按出处解析（内联字面量原样写进泛型实参，引用的名字另 import）。
      const inlineDeclarations: Record<string, OwnerDeclaration> = {};
      for (const ref of withChildren.ownerInlineRefs ?? []) {
        const inlineDeclaration = await resolveOwner(item.upstream, ref);
        if (inlineDeclaration !== undefined) inlineDeclarations[ref] = inlineDeclaration;
      }
      const entryValues = entriesByKey.get(fact.key);
      const resolved: SlotFact = {
        ...withChildren,
        ...(entryValues === undefined ? {} : { entries: entryValues }),
        ...(declaration === undefined ? {} : { ownerDeclaration: declaration }),
        ...(Object.keys(inlineDeclarations).length === 0
          ? {}
          : { ownerInlineDeclarations: inlineDeclarations }),
      };
      slots.push(resolved);
    }
    // 字典命名空间：同名的去重（同一个 ns 可能被多处声明，键域合并取并集）。
    const localeByNs = new Map<string, LocaleNamespaceFact>();
    for (const fact of item.locales) {
      const declaration =
        fact.typeRef === undefined ? undefined : await resolveOwner(item.upstream, fact.typeRef);
      const resolvedLocale: LocaleNamespaceFact = {
        ...fact,
        ...(declaration === undefined ? {} : { typeDeclaration: declaration }),
      };
      const previous = localeByNs.get(fact.ns);
      if (previous === undefined) {
        localeByNs.set(fact.ns, resolvedLocale);
        continue;
      }
      // 不排序：`LocaleNamespaceMap` 的声明顺序就是上游键的顺序（重排只会制造无意义的生成物 diff）。
      const keys = [...new Set([...(previous.keys ?? []), ...(fact.keys ?? [])])];
      localeByNs.set(fact.ns, {
        ns: fact.ns,
        ...(keys.length > 0 ? { keys } : {}),
        ...(previous.typeRef === undefined
          ? fact.typeRef === undefined
            ? {}
            : { typeRef: fact.typeRef }
          : { typeRef: previous.typeRef }),
        ...(previous.typeDeclaration === undefined
          ? declaration === undefined
            ? {}
            : { typeDeclaration: declaration }
          : { typeDeclaration: previous.typeDeclaration }),
        ...(previous.dicts === undefined
          ? fact.dicts === undefined
            ? {}
            : { dicts: fact.dicts }
          : { dicts: previous.dicts }),
        declaredIn: previous.declaredIn,
      });
    }
    result.push({
      upstream: item.upstream,
      dir: item.dir,
      slots,
      factories: item.factories,
      locales: [...localeByNs.values()],
    });
  }
  return result;
}
