// **client 入口转换器**：把上游插件的 `src/client/index.ts` 拆成我们的格式。
//
// 上游插件的形态固定为：`declare module '<slots>/client' { … }` 声明位置 / 工厂 / 字典 +
// `export const inject = […]` + `export function apply(ctx, config) { … }`（其中 `ctx.slots.*` /
// `ctx.locale.*` 与我们的机制交互）。转换器只做三件事：
//   1. 删掉 `declare module`（位置 / 工厂 / 字典已由生成物投影）与 `inject` 声明（依赖改成字段注入）；
//   2. 把 `apply` 改写成行类的 `onInit` 方法体：`ctx.slots.register / registerFactory / provideRoot /
//      inject` 与 `ctx.locale.register / bind` 翻成 `SlotRegistrar` / `LocaleRegistrar`（位置类、工厂类、
//      字典类做令牌），其余行为代码逐字保留；
//   3. 相对 import 改写成上游包的 `./src/*` 子路径（产物落在本仓包里，上游源码只读）。
//
// 认不出的 slots / locale 调用形状一律抛错（fail loud）：转换器宁可停下，也不生成半对的行。
import { posix } from "node:path";
import {
  fieldNode,
  fieldNodes,
  fieldText,
  fieldValue,
  isRecord,
  kindOf,
  nameOf,
  parseSync,
  type Node,
} from "./oxc.ts";

/** 转换产物里引用的一个类（位置类 / 工厂类 / 字典类 / 契约令牌）。 */
export interface ConvertedSymbol {
  /** 类名。 */
  readonly className: string;
  /** import 说明符（相对生成物文件或包名）。 */
  readonly specifier: string;
  /** 只用在类型位置（`import type`）：如 `satisfies <上游接口>`。 */
  readonly typeOnly?: true | undefined;
}

/** 转换一份 client 入口的输入。 */
export interface ConvertClientEntryInput {
  /** 上游包名（相对 import 改写成它的 `./src/*` 子路径）。 */
  readonly upstream: string;
  /** 入口源码全文。 */
  readonly source: string;
  /** 入口相对上游包根的路径（如 `src/client/index.ts`）。 */
  readonly sourcePath: string;
  /** 生成的行类名。 */
  readonly className: string;
  /** 位置键 → 位置类。 */
  readonly positions: Readonly<Record<string, ConvertedSymbol>>;
  /** 工厂键 → 工厂类。 */
  readonly factories: Readonly<Record<string, ConvertedSymbol>>;
  /** 字典命名空间 → 字典类。 */
  readonly dictionaries: Readonly<Record<string, ConvertedSymbol>>;
  /** 依赖名（`inject` 列表里除 `slots` / `locale`）→ 契约令牌类。 */
  readonly contracts: Readonly<Record<string, ConvertedSymbol>>;
  /** `ctx.provide('<name>', value)` 的 value 要 satisfies 的上游类型（服务名 → 类型）。 */
  readonly providedTypes?: Readonly<Record<string, ConvertedSymbol>> | undefined;
  /** 行发布的契约源码（契约生成物全文：生成抽象成员的转发实现与合并它用到的类型 import）。 */
  readonly contractSource?: string | undefined;
  /** 同步配置桩的引用（`fixedSyncedConfig`）；apply 有 config 参数时才用。 */
  readonly configHelper?: ConvertedSymbol | undefined;
  /** 机制面说明符（`SlotRegistrar` / `LocaleRegistrar` 的出处，缺省 `@morlay/zephyr-ui/contract`）。 */
  readonly mechanismSpecifier?: string | undefined;
}

/** 转换一份 client 入口的输出。 */
export interface ConvertClientEntryOutput {
  /** 生成的文件全文。 */
  readonly text: string;
  /** 被删掉的 `declare module` 模块名（诊断：它们由生成物承接）。 */
  readonly removedModules: readonly string[];
  /** 行依赖的注入名（诊断）。 */
  readonly injected: readonly string[];
  /** 被改写的位置 / 工厂键（诊断）。 */
  readonly registered: readonly string[];
  /** 行为类名（单例：apply 的状态与行为）。 */
  readonly behaviorClassName: string;
  /** 贡献类名（声明式注册；没有贡献点时 `undefined`）。 */
  readonly contributionClassName?: string | undefined;
}

/** 一处源码替换（绝对坐标）。 */
interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** 对象字面量的一行属性。 */
interface PropertyEntry {
  readonly name: string;
  readonly value: Node;
}

/** 转换过程中的可变状态（诊断与依赖收集）。 */
interface ConvertState {
  readonly usesSlots: { value: boolean };
  readonly usesLocale: { value: boolean };
  readonly registered: string[];
  readonly configProps: Set<string>;
  /** `ctx.provide('<name>', ...)` 发布过的服务名（第一项进 `extends fromCordis(契约)`）。 */
  readonly provided: string[];
}

/** 一次调用改写的上下文。 */
interface CallContext {
  readonly input: ConvertClientEntryInput;
  readonly state: ConvertState;
  readonly ctxName: string;
  readonly configName: string | undefined;
  readonly deps: ReadonlySet<string>;
  /** 行为类成员的引用前缀：行为类里是 `this.`，贡献类里是 `this.behavior.`。 */
  readonly memberPrefix: string;
  /** 行为类的成员名（被提升的顶层声明，原名）。 */
  readonly memberNames: ReadonlySet<string>;
  /** 成员在类里的实际名字（与契约成员同名时改名，避免与转发 getter 撞）。 */
  readonly memberRename: (name: string) => string;
}

/** 一个节点的源码原文。 */
function sliceOf(source: string, node: Node | undefined): string {
  if (node === undefined) return "";
  const start = node["start"];
  const end = node["end"];
  if (typeof start !== "number" || typeof end !== "number") return "";
  return source.slice(start, end);
}

/** 一个节点的起止偏移。 */
function rangeOf(node: Node): { readonly start: number; readonly end: number } {
  const start = node["start"];
  const end = node["end"];
  if (typeof start !== "number" || typeof end !== "number")
    throw new Error("[convert] 节点没有起止偏移");
  return { start, end };
}

/** 把一组替换应用到一段文本（坐标相对这段文本的起点）。 */
function applyEdits(text: string, edits: readonly Edit[]): string {
  const sorted = [...edits].sort((left, right) => left.start - right.start);
  let out = "";
  let cursor = 0;
  for (const edit of sorted) {
    if (edit.start < cursor) throw new Error("[convert] 两处改写重叠（同一段源码被改了两次）");
    out += text.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return out + text.slice(cursor);
}

/** 表达式链：`ctx.slots.register` → `["ctx", "slots", "register"]`（计算成员不算）。 */
function chainOf(node: Node | undefined): string[] | undefined {
  if (node === undefined) return undefined;
  const kind = kindOf(node);
  if (kind === "Identifier") {
    const name = fieldText(node, "name");
    return name === undefined ? undefined : [name];
  }
  if (kind !== "MemberExpression") return undefined;
  if (fieldValue(node, "computed") === true) return undefined;
  const object = chainOf(fieldNode(node, "object"));
  const property = nameOf(fieldNode(node, "property"));
  if (object === undefined || property === undefined) return undefined;
  return [...object, property];
}

/** 字符串字面量的值。 */
function stringLiteralOf(node: Node | undefined): string | undefined {
  if (node === undefined || kindOf(node) !== "Literal") return undefined;
  const value = fieldValue(node, "value");
  return typeof value === "string" ? value : undefined;
}

/** 对象字面量的属性（展开与计算键一律报错）。 */
function propertiesOf(node: Node, where: string): PropertyEntry[] {
  const entries: PropertyEntry[] = [];
  for (const property of fieldNodes(node, "properties")) {
    if (kindOf(property) !== "Property")
      throw new Error(`[convert] ${where}: 选项对象里有展开或非普通属性，转换器不认`);
    if (fieldValue(property, "computed") === true)
      throw new Error(`[convert] ${where}: 选项对象里有计算键，转换器不认`);
    if (fieldValue(property, "kind") === "get" || fieldValue(property, "kind") === "set")
      throw new Error(`[convert] ${where}: 选项对象里有 getter / setter，转换器不认`);
    const name = nameOf(fieldNode(property, "key"));
    const value = fieldNode(property, "value");
    if (name === undefined || value === undefined)
      throw new Error(`[convert] ${where}: 选项对象里有读不出名的属性`);
    entries.push({ name, value });
  }
  return entries;
}

/**
 * `import … from '<相对路径>'` 的说明符改写成上游包的 `./src/*` 子路径。
 * @param specifier - 源码里的说明符。
 * @param sourcePath - 入口相对上游包根的路径。
 * @param upstream - 上游包名。
 * @returns 改写后的说明符（非相对路径原样）。
 */
function rewriteSpecifier(specifier: string, sourcePath: string, upstream: string): string {
  if (!specifier.startsWith(".")) return specifier;
  const resolved = posix.normalize(posix.join(posix.dirname(sourcePath), specifier));
  return `${upstream}/${resolved}`;
}

/** 顶层 `import` / `export … from` 语句的相对来源改写（其余原文不变）。 */
function rewriteSourceStatement(statement: Node, input: ConvertClientEntryInput): Edit | undefined {
  const sourceNode = fieldNode(statement, "source");
  const specifier = stringLiteralOf(sourceNode);
  if (sourceNode === undefined || specifier === undefined) return undefined;
  const rewritten = rewriteSpecifier(specifier, input.sourcePath, input.upstream);
  if (rewritten === specifier) return undefined;
  const range = rangeOf(sourceNode);
  return { start: range.start, end: range.end, text: JSON.stringify(rewritten) };
}

/**
 * 一个 `slots.register` / `slots.registerFactory` 调用要用的类（按名字查表，查不到报错）。
 * @param key - 位置 / 工厂键。
 * @param kind - 注册种类。
 * @param input - 转换输入。
 * @returns 位置 / 工厂类。
 */
function symbolOfCall(
  key: string,
  kind: "register" | "registerFactory",
  input: ConvertClientEntryInput,
): ConvertedSymbol {
  const table = kind === "register" ? input.positions : input.factories;
  const symbol = table[key];
  if (symbol === undefined)
    throw new Error(
      `[convert] ${input.upstream}: ${kind} 的 ${key} 没有对应的${kind === "register" ? "位置类" : "工厂类"}（生成物缺它）`,
    );
  return symbol;
}

/** TypeScript 里同时含表达式的节点（其余 `TS*` 节点是纯类型，改名遍历时跳过）。 */
const TS_EXPRESSION_KINDS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSInstantiationExpression",
  "TSTypeAssertion",
]);

/**
 * 这个 Identifier 是「引用位置」吗（属性名 / 键名 / 声明名 / 参数名都不是）。
 * @param parent - 父节点。
 * @param key - 在父节点里的键。
 * @returns 是引用位置则为 true。
 */
function isReferencePosition(parent: Node | undefined, key: string | undefined): boolean {
  // 根节点自己是 Identifier（`renderSub(identifier)`）：就是引用。
  if (parent === undefined) return true;
  if (key === undefined) return false;
  const parentKind = kindOf(parent) ?? "";
  const computed = fieldValue(parent, "computed") === true;
  if (parentKind === "MemberExpression" && key === "property" && !computed) return false;
  if (parentKind === "Property" && key === "key" && !computed)
    return fieldValue(parent, "shorthand") === true;
  if (parentKind === "MethodDefinition" || parentKind === "PropertyDefinition") return false;
  if (parentKind === "VariableDeclarator" && key === "id") return false;
  if (
    parentKind === "FunctionDeclaration" ||
    parentKind === "FunctionExpression" ||
    parentKind === "ArrowFunctionExpression"
  ) {
    if (key === "id" || key === "params") return false;
  }
  if (parentKind === "CatchClause" && key === "param") return false;
  if (
    (parentKind === "LabeledStatement" ||
      parentKind === "BreakStatement" ||
      parentKind === "ContinueStatement") &&
    key === "label"
  )
    return false;
  return true;
}

/**
 * 把节点里「引用到 resolve 给出的名字」的标识符改写成新文本（属性名 / 键名 / 声明名 / 参数名不动）。
 * @param source - 源码全文。
 * @param root - 起点节点。
 * @param resolve - 名字 → 新文本；`undefined` 表示不改。
 * @returns 替换（绝对坐标）。
 */
function renameEdits(
  source: string,
  root: Node,
  resolve: (name: string) => string | undefined,
): Edit[] {
  const edits: Edit[] = [];
  const visit = (node: Node, parent: Node | undefined, key: string | undefined): void => {
    const kind = kindOf(node);
    if (kind === undefined) return;
    if (kind === "Identifier") {
      const name = fieldText(node, "name");
      if (name === undefined) return;
      const replacement = resolve(name);
      if (replacement === undefined) return;
      if (!isReferencePosition(parent, key)) return;
      const range = rangeOf(node);
      // 简写属性 `{ x }` → `{ x: 新文本 }`；同一个 Identifier 在 key / value 两边各访问一次，只改一次。
      if (
        parent !== undefined &&
        kindOf(parent) === "Property" &&
        fieldValue(parent, "shorthand") === true &&
        fieldValue(parent, "computed") !== true
      ) {
        if (key !== "key") return;
        edits.push({ start: range.start, end: range.end, text: `${name}: ${replacement}` });
        return;
      }
      edits.push({ start: range.start, end: range.end, text: replacement });
      return;
    }
    if (kind === "TSTypeQuery") {
      // `typeof handle`（类型位置）里的 `handle` 同样是成员引用：改成 `typeof this.handle`。
      const exprName = fieldNode(node, "exprName");
      const name = exprName === undefined ? undefined : fieldText(exprName, "name");
      if (exprName !== undefined && name !== undefined) {
        const replacement = resolve(name);
        if (replacement !== undefined) {
          const range = rangeOf(exprName);
          edits.push({ start: range.start, end: range.end, text: replacement });
        }
      }
      return;
    }
    if (kind.startsWith("TS") && !TS_EXPRESSION_KINDS.has(kind)) return;
    for (const [childKey, value] of Object.entries(node)) {
      if (childKey === "type" || childKey === "start" || childKey === "end") continue;
      if (Array.isArray(value)) {
        for (const item of value)
          if (isRecord(item) && typeof item["type"] === "string") visit(item, node, childKey);
        continue;
      }
      if (isRecord(value) && typeof value["type"] === "string") visit(value, node, childKey);
    }
  };
  visit(root, undefined, undefined);
  return edits;
}

/** 这条语句是不是 `locale.register` 注册（直接或经 `ctx.effect` 包着）——转换产物不再生成它。 */
function isLocaleRegistrationStatement(statement: Node, ctxName: string): boolean {
  if (kindOf(statement) !== "ExpressionStatement") return false;
  const expression = fieldNode(statement, "expression");
  if (expression === undefined || kindOf(expression) !== "CallExpression") return false;
  const chain = chainOf(fieldNode(expression, "callee"));
  if (chain === undefined || chain[0] !== ctxName) return false;
  if (chain.length === 3 && chain[1] === "locale" && chain[2] === "register") return true;
  if (chain.length === 2 && chain[1] === "effect") {
    const callback = fieldNodes(expression, "arguments")[0];
    const body = callback === undefined ? undefined : fieldNode(callback, "body");
    if (body === undefined) return false;
    const inner =
      kindOf(body) === "BlockStatement"
        ? fieldNodes(body, "body").find((item) => kindOf(item) === "ReturnStatement")
        : body;
    if (inner === undefined) return false;
    const call = kindOf(inner) === "ExpressionStatement" ? fieldNode(inner, "expression") : inner;
    const innerChain = call === undefined ? undefined : chainOf(fieldNode(call, "callee"));
    return (
      innerChain !== undefined &&
      innerChain.length === 3 &&
      innerChain[0] === ctxName &&
      innerChain[1] === "locale" &&
      innerChain[2] === "register"
    );
  }
  return false;
}

/**
 * 一条贡献语句是不是「座位注册」（`ctx.slots.register(…)` 或 `ctx.slots.inject(key, () => ctx.slots.register(…))`）。
 * @param statement - 语句。
 * @param ctxName - apply 的 ctx 参数名。
 * @returns 座位注册的 register 调用节点；不是则 `undefined`。
 */
function seatRegisterCallOf(statement: Node, ctxName: string): Node | undefined {
  if (kindOf(statement) !== "ExpressionStatement") return undefined;
  const expression = fieldNode(statement, "expression");
  if (expression === undefined || kindOf(expression) !== "CallExpression") return undefined;
  const chain = chainOf(fieldNode(expression, "callee"));
  if (chain === undefined || chain.length !== 3 || chain[0] !== ctxName || chain[1] !== "slots")
    return undefined;
  if (chain[2] === "register") return expression;
  if (chain[2] !== "inject") return undefined;
  const callback = fieldNodes(expression, "arguments")[1];
  const body = callback === undefined ? undefined : fieldNode(callback, "body");
  if (body === undefined || kindOf(body) !== "CallExpression") return undefined;
  const innerChain = chainOf(fieldNode(body, "callee"));
  if (innerChain === undefined || innerChain.length !== 3 || innerChain[0] !== ctxName)
    return undefined;
  return innerChain[1] === "slots" && innerChain[2] === "register" ? body : undefined;
}

/** 这条语句是不是贡献语句（`ctx.slots.*` / `ctx.locale.*` / `ctx.effect(() => ctx.locale.register(…))`）。 */
function isContributionStatement(statement: Node, ctxName: string): boolean {
  if (kindOf(statement) !== "ExpressionStatement") return false;
  const expression = fieldNode(statement, "expression");
  if (expression === undefined || kindOf(expression) !== "CallExpression") return false;
  const chain = chainOf(fieldNode(expression, "callee"));
  if (chain === undefined || chain[0] !== ctxName) return false;
  if (chain.length === 3 && (chain[1] === "slots" || chain[1] === "locale")) return true;
  if (chain.length === 2 && chain[1] === "effect") {
    const callback = fieldNodes(expression, "arguments")[0];
    const body = callback === undefined ? undefined : fieldNode(callback, "body");
    const inner =
      body === undefined
        ? undefined
        : kindOf(body) === "BlockStatement"
          ? fieldNodes(body, "body")[0]
          : body;
    if (inner === undefined || kindOf(inner) !== "ExpressionStatement") return false;
    const call = fieldNode(inner, "expression");
    const innerChain = call === undefined ? undefined : chainOf(fieldNode(call, "callee"));
    return (
      innerChain !== undefined &&
      innerChain.length === 3 &&
      innerChain[0] === ctxName &&
      innerChain[1] === "locale"
    );
  }
  return false;
}

/** 收集节点里所有「绑定名」（参数、嵌套声明、catch 参数）；与成员名撞了转换器就停下。 */
function bindingNamesOf(node: Node, out: Set<string>): void {
  const visit = (current: Node, parentKind: string | undefined): void => {
    const kind = kindOf(current) ?? "";
    if (kind === "Identifier") {
      if (
        parentKind === "params" ||
        parentKind === "id" ||
        parentKind === "param" ||
        parentKind === "VariableDeclarator"
      ) {
        const name = fieldText(current, "name");
        if (name !== undefined) out.add(name);
      }
      return;
    }
    if (kind.startsWith("TS") && !TS_EXPRESSION_KINDS.has(kind)) return;
    for (const [childKey, value] of Object.entries(current)) {
      if (childKey === "type" || childKey === "start" || childKey === "end") continue;
      if (Array.isArray(value)) {
        for (const item of value)
          if (isRecord(item) && typeof item["type"] === "string") visit(item, childKey);
        continue;
      }
      if (isRecord(value) && typeof value["type"] === "string") visit(value, childKey);
    }
  };
  visit(node, undefined);
}

/** 一个值表达式改写后的源码文本（内部再出现 slots / locale 调用也一并改写）。 */
function renderSub(node: Node, context: CallContext): string {
  const range = rangeOf(node);
  const edits: Edit[] = [];
  collectEdits(node, context, edits);
  if (context.memberNames.size > 0) {
    // 被「整体替换」的调用（register / provide …）内部自己会对子表达式递归 renderSub（含改名）；
    // 落进那些范围的改名不能重复加，否则同一段源码改两次。
    for (const edit of renameEdits(context.input.source, node, (name) =>
      context.memberNames.has(name)
        ? `${context.memberPrefix}${context.memberRename(name)}`
        : undefined,
    )) {
      const covered = edits.some((item) => edit.start >= item.start && edit.end <= item.end);
      if (!covered) edits.push(edit);
    }
  }
  const relative = edits
    .filter((edit) => edit.start >= range.start && edit.end <= range.end)
    .map((edit) => ({
      start: edit.start - range.start,
      end: edit.end - range.start,
      text: edit.text,
    }));
  return applyEdits(context.input.source.slice(range.start, range.end), relative);
}

/** `locale` 选项的值（上游是命名空间字符串）→ 字典类名。 */
function dictionaryClassOf(nsNode: Node, input: ConvertClientEntryInput): string {
  const ns = stringLiteralOf(nsNode);
  if (ns === undefined)
    throw new Error(`[convert] ${input.upstream}: register 的 locale 不是字符串字面量，转换器不认`);
  const dictionary = input.dictionaries[ns];
  if (dictionary === undefined)
    throw new Error(
      `[convert] ${input.upstream}: 字典命名空间 ${ns} 没有对应的字典类（生成物缺它）`,
    );
  return dictionary.className;
}

/** 改写一个 `slots.register` / `slots.registerFactory` 调用（不含外层 effect）。 */
function renderRegisterCall(
  call: Node,
  kind: "register" | "registerFactory",
  context: CallContext,
): string {
  const { input, state } = context;
  const args = fieldNodes(call, "arguments");
  const optionsNode = args[0];
  const componentNode = args[1];
  if (optionsNode === undefined || kindOf(optionsNode) !== "ObjectExpression")
    throw new Error(`[convert] ${input.upstream}: ${kind} 的选项不是对象字面量，转换器不认`);
  if (componentNode === undefined || args.length !== 2)
    throw new Error(
      `[convert] ${input.upstream}: ${kind} 的参数不是（选项, 组件）两参形态，转换器不认`,
    );
  const properties = propertiesOf(optionsNode, `${kind} 选项`);
  const valueOf = (name: string): Node | undefined =>
    properties.find((entry) => entry.name === name)?.value;
  const key = stringLiteralOf(valueOf("name"));
  if (key === undefined)
    throw new Error(`[convert] ${input.upstream}: ${kind} 的 name 不是字符串字面量，转换器不认`);
  state.registered.push(key);
  const symbol = symbolOfCall(key, kind, input);
  state.usesSlots.value = true;
  const entryParts: string[] = [];
  const optionParts: string[] = [];
  const allowed = new Set([
    "name",
    "children",
    ...(kind === "register"
      ? ["key", "id", "order", "select", "priority", "store", "inject", "locale", "registrant"]
      : ["scope", "inline", "store", "inject", "locale", "slots"]),
  ]);
  for (const property of properties) {
    if (!allowed.has(property.name))
      throw new Error(
        `[convert] ${input.upstream}: ${kind}(${key}) 的选项里有转换器不认的键 ${property.name}`,
      );
    if (
      property.name === "name" ||
      property.name === "children" ||
      property.name === "scope" ||
      property.name === "inline"
    )
      continue;
    if (
      property.name === "key" ||
      property.name === "id" ||
      property.name === "order" ||
      property.name === "select"
    ) {
      entryParts.push(`${property.name}: ${renderSub(property.value, context)}`);
      continue;
    }
    if (property.name === "locale") {
      optionParts.push(`locale: ${dictionaryClassOf(property.value, input)}`);
      continue;
    }
    optionParts.push(`${property.name}: ${renderSub(property.value, context)}`);
  }
  const ordered = [
    ...(entryParts.length === 0 ? [] : [`entry: { ${entryParts.join(", ")} }`]),
    ...optionParts,
  ];
  const component = renderSub(componentNode, context);
  const optionsText =
    ordered.length === 0
      ? ""
      : `, {\n${ordered.map((part) => "    " + part + ",").join("\n")}\n  }`;
  return `this.slots.${kind}(${symbol.className}, ${component}${optionsText})`;
}

/** 改写一个 `slots.inject(key, () => slots.register|registerFactory(…))` 调用：整体等父声明后注册。 */
function renderInjectCall(call: Node, context: CallContext): string {
  const { input, ctxName } = context;
  const args = fieldNodes(call, "arguments");
  const key = stringLiteralOf(args[0]);
  const callback = args[1];
  if (key === undefined || callback === undefined)
    throw new Error(
      `[convert] ${input.upstream}: slots.inject 的参数不是（键, 回调）两参形态，转换器不认`,
    );
  const callbackKind = kindOf(callback);
  if (callbackKind !== "ArrowFunctionExpression" && callbackKind !== "FunctionExpression")
    throw new Error(
      `[convert] ${input.upstream}: slots.inject(${key}) 的第二参不是函数，转换器不认`,
    );
  const inner = fieldNode(callback, "body");
  if (inner === undefined || kindOf(inner) !== "CallExpression")
    throw new Error(
      `[convert] ${input.upstream}: slots.inject(${key}) 的回调体不是单个 slots.register/registerFactory 调用，转换器不认`,
    );
  const chain = chainOf(fieldNode(inner, "callee"));
  const method =
    chain?.length === 3 && chain[0] === ctxName && chain[1] === "slots" ? chain[2] : undefined;
  if (method !== "register" && method !== "registerFactory")
    throw new Error(
      `[convert] ${input.upstream}: slots.inject(${key}) 的回调体不是 slots.register / slots.registerFactory 调用，转换器不认`,
    );
  const innerOptions = fieldNodes(inner, "arguments")[0];
  if (innerOptions === undefined || kindOf(innerOptions) !== "ObjectExpression")
    throw new Error(
      `[convert] ${input.upstream}: slots.inject(${key}) 里的注册选项不是对象字面量，转换器不认`,
    );
  const innerName = stringLiteralOf(
    propertiesOf(innerOptions, `slots.inject(${key}) 里的注册选项`).find(
      (entry) => entry.name === "name",
    )?.value,
  );
  if (innerName !== key)
    throw new Error(
      `[convert] ${input.upstream}: slots.inject(${key}) 里注册的 name 是 ${String(innerName)}，两处不一致`,
    );
  return `${ctxName}.effect(() => ${renderRegisterCall(inner, method, context)})`;
}

/** 改写一个 `locale.register` / `locale.bind` 调用。 */
function renderLocaleCall(call: Node, method: string, context: CallContext): string {
  const { input, state } = context;
  const args = fieldNodes(call, "arguments");
  const nsNode = args[0];
  if (nsNode === undefined)
    throw new Error(`[convert] ${input.upstream}: locale.${method} 没有参数，转换器不认`);
  const ns = stringLiteralOf(nsNode);
  if (ns === undefined)
    throw new Error(
      `[convert] ${input.upstream}: locale.${method} 的命名空间不是字符串字面量，转换器不认`,
    );
  const dictionary = input.dictionaries[ns];
  if (dictionary === undefined)
    throw new Error(
      `[convert] ${input.upstream}: 字典命名空间 ${ns} 没有对应的字典类（生成物缺它）`,
    );
  state.usesLocale.value = true;
  if (method === "register") {
    // 字典数据写在字典类的 `@LocaleNamespace({ locales })` 上：注册只交字典类。
    return `this.locale.register(${dictionary.className})`;
  }
  return `this.locale.bind(${dictionary.className})`;
}

/**
 * 收集一个节点树里的全部改写。
 * @param node - 起点。
 * @param context - 调用上下文。
 * @param edits - 输出（绝对坐标）。
 */
function collectEdits(node: Node, context: CallContext, edits: Edit[]): void {
  const { input, state, ctxName, configName, deps } = context;
  const kind = kindOf(node);
  const range = rangeOf(node);
  if (kind === "CallExpression") {
    const chain = chainOf(fieldNode(node, "callee"));
    if (
      chain !== undefined &&
      chain.length === 2 &&
      chain[0] === ctxName &&
      chain[1] === "provide"
    ) {
      // `ctx.provide('<name>', value)`：给 value 加 `satisfies <契约类>`——zephyr 的 `provide` 类型面
      // 是 `unknown`，不加就没有上下文类型（上游 `(source, signal) => …` 会变成隐式 any）。
      const args = fieldNodes(node, "arguments");
      const nameNode = args[0];
      const valueNode = args[1];
      const name = stringLiteralOf(nameNode);
      const contract = name === undefined ? undefined : input.providedTypes?.[name];
      if (
        name !== undefined &&
        nameNode !== undefined &&
        valueNode !== undefined &&
        contract !== undefined
      ) {
        state.provided.push(name);
        edits.push({
          start: range.start,
          end: range.end,
          text:
            `{ const serviceFace = ${renderSub(valueNode, context)} satisfies ${contract.className}; ` +
            `this.face = serviceFace; }`,
        });
        return;
      }
    }
    if (chain !== undefined && chain.length === 3 && chain[0] === ctxName) {
      if (chain[1] === "slots") {
        const method = chain[2];
        if (method === "inject") {
          edits.push({ start: range.start, end: range.end, text: renderInjectCall(node, context) });
          return;
        }
        if (method === "register" || method === "registerFactory") {
          const text = `${ctxName}.effect(() => ${renderRegisterCall(node, method, context)})`;
          edits.push({ start: range.start, end: range.end, text });
          return;
        }
        if (method === "provideRoot") {
          state.usesSlots.value = true;
          const contribution = fieldNodes(node, "arguments")[0];
          if (contribution === undefined)
            throw new Error(`[convert] ${input.upstream}: slots.provideRoot 没有参数`);
          const inner = renderSub(contribution, context);
          edits.push({
            start: range.start,
            end: range.end,
            text: `${ctxName}.effect(() => this.slots.provideRoot(${inner}))`,
          });
          return;
        }
        throw new Error(`[convert] ${input.upstream}: 认不出的 slots.${method} 调用`);
      }
      if (chain[1] === "locale") {
        const method = chain[2];
        if (method !== "register" && method !== "bind")
          throw new Error(`[convert] ${input.upstream}: 认不出的 locale.${method} 调用`);
        edits.push({
          start: range.start,
          end: range.end,
          text: renderLocaleCall(node, method, context),
        });
        return;
      }
    }
  }
  if (kind === "MemberExpression") {
    const object = fieldNode(node, "object");
    const property = nameOf(fieldNode(node, "property"));
    if (
      object !== undefined &&
      kindOf(object) === "Identifier" &&
      fieldText(object, "name") === ctxName &&
      property !== undefined &&
      deps.has(property)
    ) {
      edits.push({
        start: range.start,
        end: range.end,
        text: `${context.memberPrefix}${property}`,
      });
      return;
    }
    if (
      configName !== undefined &&
      object !== undefined &&
      kindOf(object) === "Identifier" &&
      fieldText(object, "name") === configName &&
      property !== undefined
    ) {
      state.configProps.add(property);
    }
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value)
        if (isRecord(item) && typeof item["type"] === "string") collectEdits(item, context, edits);
      continue;
    }
    if (isRecord(value) && typeof value["type"] === "string") collectEdits(value, context, edits);
  }
}

/** `const inject = ['slots', 'locale']` 的字符串列表。 */
function stringListOf(node: Node | undefined): string[] {
  if (node === undefined || kindOf(node) !== "ArrayExpression") return [];
  const names: string[] = [];
  for (const element of fieldNodes(node, "elements")) {
    const value = stringLiteralOf(element);
    if (value !== undefined) names.push(value);
  }
  return names;
}

/** 一份 import 聚合表：说明符 → 值名 / 类型名两组。 */
interface ImportTable {
  readonly bySpecifier: Map<string, { values: Set<string>; types: Set<string> }>;
}

/** 往聚合表里加一个名字（按类名去重）。 */
function addImport(table: ImportTable, symbol: ConvertedSymbol): void {
  const group = table.bySpecifier.get(symbol.specifier) ?? { values: new Set(), types: new Set() };
  (symbol.typeOnly === true ? group.types : group.values).add(symbol.className);
  table.bySpecifier.set(symbol.specifier, group);
}

/** 聚合表 → import 语句文本（按说明符排序；同名的值与类型分两行）。 */
function renderImports(table: ImportTable): string[] {
  const lines: string[] = [];
  for (const [specifier, group] of [...table.bySpecifier.entries()].sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    if (group.values.size > 0)
      lines.push(
        `import { ${[...group.values].sort().join(", ")} } from ${JSON.stringify(specifier)};`,
      );
    if (group.types.size > 0)
      lines.push(
        `import type { ${[...group.types].sort().join(", ")} } from ${JSON.stringify(specifier)};`,
      );
  }
  return lines;
}

/** 正则转义（名字里可能有 $）。 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/** 一个名字在文本里有没有被用到（按标识符边界判）。 */
function isNameUsed(name: string, haystack: string): boolean {
  return new RegExp(`(^|[^A-Za-z0-9_$])${escapeRegExp(name)}([^A-Za-z0-9_$]|$)`, "u").test(
    haystack,
  );
}

/** 这个名字在上游源码里是不是已经有 import / 本地声明（有就不用我们再 import）。 */
function isBoundInSource(name: string, text: string): boolean {
  const escaped = escapeRegExp(name);
  if (new RegExp(`^import\\b[^\\n]*\\b${escaped}\\b`, "mu").test(text)) return true;
  return new RegExp(
    `^\\s*(?:export\\s+)?(?:declare\\s+)?(?:interface|type|class|enum|function|const|let|var)\\s+${escaped}\\b`,
    "mu",
  ).test(text);
}

/** 一条 import 语句重建后的文本（只保留用到的 specifier）；全被剪掉时返回 `undefined`。 */
function renderPrunedImport(statement: Node, source: string, restText: string): string | undefined {
  const range = rangeOf(statement);
  const statementText = source.slice(range.start, range.end);
  const specifiers = fieldNodes(statement, "specifiers");
  const typeOnly = fieldText(statement, "importKind") === "type";
  if (specifiers.length === 0) {
    // `import type {} from 'x'` 只为 declare module 增广（已删）；`import 'x'` 是副作用导入，留。
    return statementText.includes(" from ") ? undefined : statementText;
  }
  const defaults: string[] = [];
  const namespaces: string[] = [];
  const named: string[] = [];
  for (const specifier of specifiers) {
    const local = nameOf(fieldNode(specifier, "local")) ?? nameOf(specifier);
    if (local === undefined) continue;
    if (!isNameUsed(local, restText)) continue;
    const kind = kindOf(specifier);
    if (kind === "ImportDefaultSpecifier") {
      defaults.push(local);
      continue;
    }
    if (kind === "ImportNamespaceSpecifier") {
      namespaces.push(local);
      continue;
    }
    const imported = nameOf(fieldNode(specifier, "imported")) ?? local;
    const specifierType = !typeOnly && fieldText(specifier, "importKind") === "type";
    named.push(
      `${specifierType ? "type " : ""}${imported === local ? local : `${imported} as ${local}`}`,
    );
  }
  const kept = defaults.length + namespaces.length + named.length;
  if (kept === 0) return undefined;
  if (kept === specifiers.length) return statementText;
  const parts: string[] = [];
  if (defaults.length > 0) parts.push(defaults.join(", "));
  if (namespaces.length > 0) parts.push(...namespaces.map((name) => `* as ${name}`));
  if (named.length > 0) parts.push(`{ ${named.join(", ")} }`);
  const specifier = stringLiteralOf(fieldNode(statement, "source")) ?? "";
  return `import ${typeOnly ? "type " : ""}${parts.join(", ")} from ${JSON.stringify(specifier)};`;
}

/**
 * 后处理转换产物的顶层 import / export：
 * - 删掉 `import type {} from 'x'`（只为已删的 declare module 增广）；
 * - 删掉 `export … from` 转出（产物不是上游包的公开面，且本仓判据禁止跨面 re-export）；
 * - 剪掉没用到的 import 名字（删掉 declare module 后一部分类型 import 变成未用）。
 * @param text - 产物全文（含类定义）。
 * @param path - 诊断用路径。
 * @returns 清理后的全文。
 */
function pruneTopLevelImports(text: string, path: string): string {
  // 第一趟：删掉 re-export 转出与 `import type {}` 空块（先删，第二趟剪 import 时才算得准）。
  // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
  const firstFile = parseSync(path, text);
  const dropped: Edit[] = [];
  for (const statement of fieldNodes(firstFile.program, "body")) {
    const kind = kindOf(statement);
    const range = rangeOf(statement);
    if (kind === "ExportAllDeclaration") {
      dropped.push({ start: range.start, end: range.end, text: "" });
      continue;
    }
    if (
      kind === "ExportNamedDeclaration" &&
      fieldNode(statement, "declaration") === undefined &&
      fieldNode(statement, "source") !== undefined
    ) {
      dropped.push({ start: range.start, end: range.end, text: "" });
    }
  }
  const cleaned = dropped.length === 0 ? text : applyEdits(text, dropped);
  // 第二趟：剪掉没用到的 import 名字（删掉 declare module 后一部分类型 import 变成未用）。
  // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
  const file = parseSync(path, cleaned);
  const edits: Edit[] = [];
  for (const statement of fieldNodes(file.program, "body")) {
    if (kindOf(statement) !== "ImportDeclaration") continue;
    const range = rangeOf(statement);
    const restText = cleaned.slice(0, range.start) + cleaned.slice(range.end);
    const rendered = renderPrunedImport(statement, cleaned, restText);
    if (rendered === cleaned.slice(range.start, range.end)) continue;
    edits.push({ start: range.start, end: range.end, text: rendered ?? "" });
  }
  // 第三趟：去掉未使用的 catch 形参（`catch (_error)` → `catch`；上游代码里的写法）。
  const visitCatch = (node: unknown): void => {
    if (!isRecord(node)) return;
    if (kindOf(node) === "CatchClause") {
      const param = fieldNode(node, "param");
      const body = fieldNode(node, "body");
      const name = param === undefined ? undefined : nameOf(param);
      if (param !== undefined && body !== undefined && name !== undefined && name.startsWith("_")) {
        const bodyText = sliceOf(cleaned, body);
        if (!isNameUsed(name, bodyText)) {
          const range = rangeOf(param);
          const open = cleaned.lastIndexOf("(", range.start);
          const close = cleaned.indexOf(")", range.end);
          // 连带 `catch` 后那个空格一起删：`catch (_e) {` → `catch {`（不是 `catch  {`）。
          const start = open > 0 && cleaned[open - 1] === " " ? open - 1 : open;
          if (open !== -1 && close !== -1) edits.push({ start, end: close + 1, text: "" });
        }
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const item of value) visitCatch(item);
        continue;
      }
      visitCatch(value);
    }
  };
  visitCatch(file.program);
  if (edits.length === 0) return cleaned;
  return applyEdits(cleaned, edits);
}

/** 契约类的一个抽象成员（生成转发实现用）。 */
export interface ConvertedContractMember {
  /** 成员名。 */
  readonly name: string;
  /** 属性（getter 转发）还是方法。 */
  readonly kind: "property" | "method";
  /** 方法的类型参数原文（`<K extends ...>`）；属性为空串。 */
  readonly typeParameters: string;
  /** 参数表原文（`a: T, b?: U`）；属性为空串。 */
  readonly params: string;
  /** 返回类型原文；属性为空串。 */
  readonly returns: string;
  /** 转发调用的实参名列表（`a, b`）。 */
  readonly argumentNames: string;
}

/** 一个参数的绑定名（标识符 / 带默认值 / 剩余参数）。 */
function paramNameOfNode(param: Node): string {
  const kind = kindOf(param);
  if (kind === "AssignmentPattern") return nameOf(fieldNode(param, "left")) ?? "";
  if (kind === "RestElement") return nameOf(fieldNode(param, "argument")) ?? "";
  return nameOf(param) ?? "";
}

/**
 * 从契约源码里读一个契约类的抽象成员（属性 / 方法）。
 * @param contractSource - 契约文件全文。
 * @param className - 契约类名。
 * @param path - 诊断用路径。
 * @returns 抽象成员列表（源码顺序）。
 */
export function contractMembersOf(
  contractSource: string,
  className: string,
  path = "contract.contract.client.ts",
): ConvertedContractMember[] {
  // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
  const file = parseSync(path, contractSource);
  const members: ConvertedContractMember[] = [];
  const visit = (node: unknown): void => {
    if (!isRecord(node)) return;
    if (kindOf(node) === "ClassDeclaration" && nameOf(fieldNode(node, "id")) === className) {
      for (const member of fieldNodes(node, "body", "body")) {
        const kind = kindOf(member);
        // oxc 的 AST：抽象成员是 `TSAbstractPropertyDefinition` / `TSAbstractMethodDefinition`（没有 abstract 字段）。
        const isAbstractProperty = kind === "TSAbstractPropertyDefinition";
        const isAbstractMethod = kind === "TSAbstractMethodDefinition";
        if (!isAbstractProperty && !isAbstractMethod) continue;
        const name = nameOf(fieldNode(member, "key"));
        if (name === undefined) continue;
        if (isAbstractProperty) {
          members.push({
            name,
            kind: "property",
            typeParameters: "",
            params: "",
            returns: "",
            argumentNames: "",
          });
          continue;
        }
        const value = fieldNode(member, "value") ?? member;
        const paramNodes = fieldNodes(value, "params");
        members.push({
          name,
          kind: "method",
          typeParameters: sliceOf(contractSource, fieldNode(value, "typeParameters")),
          params: paramNodes.map((param) => sliceOf(contractSource, param)).join(", "),
          returns:
            sliceOf(contractSource, fieldNode(value, "returnType", "typeAnnotation")) || "void",
          argumentNames: paramNodes.map(paramNameOfNode).join(", "),
        });
      }
      return;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const item of value) visit(item);
        continue;
      }
      visit(value);
    }
  };
  visit(file.program);
  return members;
}

/** 契约类成员的转发实现（继承契约的行要逐个实现抽象成员）。 */
function renderContractForwarders(members: readonly ConvertedContractMember[]): string[] {
  return members.map((member) =>
    member.kind === "property"
      ? `  get ${member.name}() { return this.face.${member.name}; }`
      : `  ${member.name}${member.typeParameters}(${member.params}): ${member.returns} { return this.face.${member.name}(${member.argumentNames}); }`,
  );
}

/**
 * 把一份上游 client 入口转换成我们的行模块。
 * @param input - 入口源码、类名与符号表。
 * @returns 生成文件全文与诊断。
 */
export function convertClientEntry(input: ConvertClientEntryInput): ConvertClientEntryOutput {
  // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
  const file = parseSync(input.sourcePath, input.source);
  const statements = fieldNodes(file.program, "body");
  const state: ConvertState = {
    usesSlots: { value: false },
    usesLocale: { value: false },
    registered: [],
    configProps: new Set<string>(),
    provided: [],
  };
  const removedModules: string[] = [];
  const edits: Edit[] = [];
  const importEdits: Edit[] = [];
  let injectNames: string[] = [];
  let applyNode: Node | undefined;
  for (const statement of statements) {
    const kind = kindOf(statement);
    if (kind === "ImportDeclaration" || kind === "ExportAllDeclaration") {
      const edit = rewriteSourceStatement(statement, input);
      if (edit !== undefined) importEdits.push(edit);
      continue;
    }
    if (kind === "TSModuleDeclaration") {
      const moduleName =
        nameOf(fieldNode(statement, "id")) ?? fieldText(statement, "id", "value") ?? "";
      removedModules.push(moduleName);
      const range = rangeOf(statement);
      edits.push({ start: range.start, end: range.end, text: "" });
      continue;
    }
    if (kind === "ExportNamedDeclaration") {
      const declaration = fieldNode(statement, "declaration");
      if (
        kindOf(declaration) === "FunctionDeclaration" &&
        nameOf(fieldNode(declaration, "id")) === "apply"
      ) {
        applyNode = declaration;
        continue;
      }
      if (kindOf(declaration) === "VariableDeclaration") {
        const declarator = fieldNodes(declaration, "declarations")[0];
        if (nameOf(fieldNode(declarator, "id")) === "inject") {
          injectNames = stringListOf(fieldNode(declarator, "init"));
          const range = rangeOf(statement);
          edits.push({ start: range.start, end: range.end, text: "" });
          continue;
        }
      }
      const edit = rewriteSourceStatement(statement, input);
      if (edit !== undefined) importEdits.push(edit);
      continue;
    }
  }
  if (applyNode === undefined)
    throw new Error(
      `[convert] ${input.upstream}: ${input.sourcePath} 里没有找到 export function apply`,
    );
  const params = fieldNodes(applyNode, "params");
  const ctxName = nameOf(params[0]) ?? "ctx";
  const configParam = params[1];
  const configName = configParam === undefined ? undefined : (nameOf(configParam) ?? "config");
  const configType =
    configParam === undefined
      ? undefined
      : sliceOf(input.source, fieldNode(configParam, "typeAnnotation", "typeAnnotation"));
  const deps = new Set(injectNames.filter((name) => name !== "slots" && name !== "locale"));
  for (const dep of deps) {
    if (input.contracts[dep] === undefined)
      throw new Error(`[convert] ${input.upstream}: 依赖 ${dep} 没有对应的契约令牌类`);
  }
  const bodyNode = fieldNode(applyNode, "body");
  if (bodyNode === undefined || kindOf(bodyNode) !== "BlockStatement")
    throw new Error(`[convert] ${input.upstream}: apply 没有函数体`);
  // 拆 apply 的顶层语句：声明 → 行为类成员；slots / locale 调用 → 贡献类；其余 → 行为类 onInit。
  const memberDecls: Node[] = [];
  const behaviorStatements: Node[] = [];
  const seatStatements: Node[] = [];
  const contributionStatements: Node[] = [];
  for (const statement of fieldNodes(bodyNode, "body")) {
    const kind = kindOf(statement);
    if (kind === "VariableDeclaration" || kind === "FunctionDeclaration") {
      memberDecls.push(statement);
      continue;
    }
    // 字典注册不由转换产物承担：字典类在 `@LocaleNamespace({ locales })` 上带数据，
    // 机制启动时按字典清单自动注册（`localeDictionaries`）。
    if (isLocaleRegistrationStatement(statement, ctxName)) continue;
    if (seatRegisterCallOf(statement, ctxName) !== undefined) {
      seatStatements.push(statement);
      continue;
    }
    if (isContributionStatement(statement, ctxName)) {
      contributionStatements.push(statement);
      continue;
    }
    behaviorStatements.push(statement);
  }
  // 成员名：顶层声明的名字（嵌套绑定与它撞名就停下——改名不做作用域分析）。
  const memberNames = new Set<string>();
  // ctx 的 config 参数也是成员（成员方法里要 `this.config.xxx`）：类型在类上声明，onInit 里赋值。
  if (configName !== undefined) memberNames.add(configName);
  for (const decl of memberDecls) {
    if (kindOf(decl) === "FunctionDeclaration") {
      const name = nameOf(fieldNode(decl, "id"));
      if (name !== undefined) memberNames.add(name);
      continue;
    }
    for (const declarator of fieldNodes(decl, "declarations")) {
      const name = nameOf(fieldNode(declarator, "id"));
      if (name === undefined)
        throw new Error(
          `[convert] ${input.upstream}: 成员声明不是简单标识符（模式/解构），转换器不认`,
        );
      memberNames.add(name);
    }
  }
  const bindings = new Set<string>();
  bindingNamesOf(bodyNode, bindings);
  for (const name of memberNames) bindings.delete(name);
  for (const name of bindings) {
    if (memberNames.has(name))
      throw new Error(`[convert] ${input.upstream}: 成员名 ${name} 与嵌套绑定重名，转换器不认`);
  }
  // 行发布的服务 → 它的契约：行为类 `extends 契约`（令牌 = 契约），契约成员逐个转发给 `this.face`。
  const providedNames: string[] = [];
  const scanProvide = (node: unknown): void => {
    if (!isRecord(node)) return;
    if (kindOf(node) === "CallExpression") {
      const chain = chainOf(fieldNode(node, "callee"));
      if (
        chain !== undefined &&
        chain.length === 2 &&
        chain[0] === ctxName &&
        chain[1] === "provide"
      ) {
        const name = stringLiteralOf(fieldNodes(node, "arguments")[0]);
        if (name !== undefined) providedNames.push(name);
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const item of value) scanProvide(item);
        continue;
      }
      scanProvide(value);
    }
  };
  scanProvide(bodyNode);
  const providedContract = providedNames
    .map((name) => input.contracts[name])
    .find((item) => item !== undefined);
  const providedType = providedNames
    .map((name) => input.providedTypes?.[name]?.className)
    .find((item) => item !== undefined);
  const contractMembers =
    providedContract === undefined || input.contractSource === undefined
      ? []
      : contractMembersOf(input.contractSource, providedContract.className);
  const contractMemberNames = new Set(contractMembers.map((member) => member.name));
  // 与契约成员同名的提升成员改名（加 `State`）：否则类里同时有转发 getter 与同名字段。
  const memberRename = (name: string): string =>
    contractMemberNames.has(name) ? `${name}State` : name;
  const behaviorClassName = `${input.className}Behavior`;
  const contributionClassName = `${input.className}Contribution`;
  const behaviorContext: CallContext = {
    input,
    state,
    ctxName,
    configName,
    deps,
    memberPrefix: "this.",
    memberNames,
    memberRename,
  };
  const contributionContext: CallContext = {
    input,
    state,
    ctxName,
    configName,
    deps,
    memberPrefix: "this.behavior.",
    memberNames,
    memberRename,
  };
  // 成员提升：`const/let/function` → 类成员（引用改 `this.`）。
  // 贡献类（`this.behavior.<name>`）用到的成员才 public：导出类的 public 成员类型必须可命名
  // （上游内部类型 `MenuState` 没导出，public 字段推断出它会 TS4029）。
  const contributionReferences = new Set<string>();
  for (const name of memberNames) {
    // 贡献语句 / 座位语句里出现 `<name>`（成员引用）→ 该成员要 public。
    const used = [...contributionStatements, ...seatStatements].some((statement) =>
      isNameUsed(name, sliceOf(input.source, statement)),
    );
    if (used) contributionReferences.add(memberRename(name));
  }
  const memberLines: string[] = [];
  if (configName !== undefined && configType !== undefined && configType !== "") {
    memberLines.push(`  ${configName}!: ${configType};`);
  }
  for (const decl of memberDecls) {
    if (kindOf(decl) === "FunctionDeclaration") {
      const name = memberRename(nameOf(fieldNode(decl, "id")) ?? "");
      const typeParameters = sliceOf(input.source, fieldNode(decl, "typeParameters"));
      const paramsText = fieldNodes(decl, "params")
        .map((param) => renderSub(param, behaviorContext))
        .join(", ");
      const returns = sliceOf(input.source, fieldNode(decl, "returnType"));
      const body = fieldNode(decl, "body");
      const bodyText = body === undefined ? "{}" : renderSub(body, behaviorContext);
      memberLines.push(`  ${name}${typeParameters}(${paramsText})${returns} ${bodyText}`);
      continue;
    }
    const kind = fieldText(decl, "kind") ?? "let";
    for (const declarator of fieldNodes(decl, "declarations")) {
      const name = memberRename(nameOf(fieldNode(declarator, "id")) ?? "");
      // 类型注解里的 `typeof <成员>` 也要跟着改名（`store: typeof handle` → `typeof this.handle`）。
      let typeText = sliceOf(input.source, fieldNode(declarator, "id", "typeAnnotation"));
      for (const member of memberNames) {
        typeText = typeText.replace(
          new RegExp(`\\btypeof ${member}\\b`, "gu"),
          `typeof this.${memberRename(member)}`,
        );
      }
      const init = fieldNode(declarator, "init");
      if (init === undefined) {
        const annotation = typeText.replace(/^:/u, "").trim();
        memberLines.push(annotation === "" ? `  ${name}: unknown;` : `  ${name}!: ${annotation};`);
        continue;
      }
      const keyword = kind === "const" ? "readonly " : "";
      const visibility = contributionReferences.has(name) ? "" : "private ";
      const initText = renderSub(init, behaviorContext);
      // 初始化器里引用注入字段（`this.locale` / `this.slots` / deps）：构造期字段初始化时注入还是占位
      // （装配器在 onInit 前才填值），所以改成 getter —— 读的时候注入已就位。
      const injectedNames = [
        "locale",
        "slots",
        ...deps,
        ...(configName === undefined ? [] : [configName]),
      ];
      const usesInjected = injectedNames.some((field) =>
        new RegExp(`\\bthis\\.${field}\\b`, "u").test(initText),
      );
      if (usesInjected) {
        memberLines.push(`  ${visibility}get ${name}() { return ${initText}; }`);
        continue;
      }
      memberLines.push(`  ${visibility}${keyword}${name}${typeText} = ${initText};`);
    }
  }
  const behaviorStatementLines = behaviorStatements.map((statement) =>
    renderSub(statement, behaviorContext),
  );
  const contributionStatementLines = contributionStatements.map((statement) =>
    renderSub(statement, contributionContext),
  );
  // 座位类：`@Seat(位置, { entry })` + `SlotSeat` 子类（组件 / 字典 / store / 注入面各一个钩子）。
  const seatTexts: string[] = [];
  const usedSeatNames = new Set<string>();
  for (const statement of seatStatements) {
    const call = seatRegisterCallOf(statement, ctxName);
    if (call === undefined) continue;
    const args = fieldNodes(call, "arguments");
    const optionsNode = args[0];
    const componentNode = args[1];
    if (
      optionsNode === undefined ||
      kindOf(optionsNode) !== "ObjectExpression" ||
      componentNode === undefined
    )
      throw new Error(
        `[convert] ${input.upstream}: 座位注册不是（选项, 组件）两参形态，转换器不认`,
      );
    const properties = propertiesOf(optionsNode, "座位注册选项");
    const valueOf = (name: string): Node | undefined =>
      properties.find((entry) => entry.name === name)?.value;
    const key = stringLiteralOf(valueOf("name"));
    if (key === undefined)
      throw new Error(`[convert] ${input.upstream}: 座位注册的 name 不是字符串字面量`);
    // `slots.inject(key, () => register(...))`：两处键必须一致（与旧的 renderInjectCall 同一条校验）。
    const statementExpression = fieldNode(statement, "expression");
    const statementChain =
      statementExpression === undefined
        ? undefined
        : chainOf(fieldNode(statementExpression, "callee"));
    if (statementChain?.[2] === "inject") {
      const injectedKey = stringLiteralOf(fieldNodes(statementExpression, "arguments")[0]);
      if (injectedKey !== key)
        throw new Error(
          `[convert] ${input.upstream}: slots.inject(${String(injectedKey)}) 里注册的 name 是 ${key}，两处不一致`,
        );
    }
    state.registered.push(key);
    const position = input.positions[key];
    if (position === undefined)
      throw new Error(`[convert] ${input.upstream}: 座位注册的 ${key} 没有对应的位置类`);
    const componentName = nameOf(componentNode) ?? "Component";
    let seatName = `${componentName}Seat`;
    while (usedSeatNames.has(seatName)) seatName = `${seatName}_`;
    usedSeatNames.add(seatName);
    const optionParts: string[] = [];
    const entryParts: string[] = [];
    for (const fieldName of ["key", "id", "order"] as const) {
      const value = valueOf(fieldName);
      if (value === undefined) continue;
      const mapped = fieldName === "key" ? "entry" : fieldName;
      entryParts.push(`${mapped}: ${renderSub(value, contributionContext)}`);
    }
    if (entryParts.length > 0) optionParts.push(`entry: { ${entryParts.join(", ")} }`);
    const priority = valueOf("priority");
    if (priority !== undefined)
      optionParts.push(`priority: ${renderSub(priority, contributionContext)}`);
    const optionText = optionParts.length === 0 ? "" : `, { ${optionParts.join(", ")} }`;
    const localeNode = valueOf("locale");
    const storeNode = valueOf("store");
    const injectNode = valueOf("inject");
    const lines: string[] = [
      `@Seat(${position.className}${optionText})`,
      `export class ${seatName} extends SlotSeat<typeof ${position.className}> {`,
      `  private readonly behavior = inject(${behaviorClassName});`,
      "",
      "  protected override seatComponent() {",
      `    return ${renderSub(componentNode, contributionContext)};`,
      "  }",
    ];
    if (localeNode !== undefined)
      lines.push(
        "",
        "  protected override seatLocale() {",
        `    return ${dictionaryClassOf(localeNode, input)};`,
        "  }",
      );
    if (storeNode !== undefined)
      lines.push(
        "",
        "  protected override seatStore(): StoreDecl | undefined {",
        `    return ${renderSub(storeNode, contributionContext)};`,
        "  }",
      );
    if (injectNode !== undefined) {
      if (kindOf(injectNode) !== "ArrowFunctionExpression")
        throw new Error(`[convert] ${input.upstream}: 座位的 inject 不是箭头函数，转换器不认`);
      const body = fieldNode(injectNode, "body");
      if (body === undefined)
        throw new Error(`[convert] ${input.upstream}: 座位的 inject 没有函数体`);
      lines.push(
        "",
        "  protected override seatInject() {",
        `    return ${renderSub(body, contributionContext)};`,
        "  }",
      );
    }
    lines.push("}");
    seatTexts.push(lines.join("\n"));
  }

  const configProps = configName === undefined ? [] : [...state.configProps].sort();
  const configLine =
    configName === undefined || configType === undefined || configType === ""
      ? undefined
      : `    this.${configName} = this.rowConfig ?? ${input.configHelper?.className ?? "fixedSyncedConfig"}([${configProps
          .map((prop) => JSON.stringify(prop))
          .join(", ")}]);`;
  const isAsync = fieldValue(applyNode, "async") === true;
  const indent = (lines: readonly string[]): string[] =>
    lines.flatMap((line) => line.split("\n").map((part) => (part === "" ? "" : `  ${part}`)));
  const faceLines: string[] =
    providedContract === undefined
      ? []
      : [
          `  private face!: ${providedType ?? providedContract.className};`,
          "",
          ...renderContractForwarders(contractMembers),
          ...(contractMembers.length === 0 ? [] : [""]),
        ];
  const depsFields = [...deps].sort().map((dep) => {
    const token = input.contracts[dep];
    return `  readonly ${dep} = inject(${token?.className ?? "unknown"});`;
  });
  const behaviorTextJoined = [...memberLines, ...behaviorStatementLines].join("\n");
  const behaviorMechanismFields: string[] = [];
  if (behaviorTextJoined.includes("this.locale"))
    behaviorMechanismFields.push("  private readonly locale = inject(LocaleRegistrar);");
  if (behaviorTextJoined.includes("this.slots"))
    behaviorMechanismFields.push("  private readonly slots = inject(SlotRegistrar);");
  const behaviorBody = [
    ...behaviorMechanismFields,
    ...memberLines,
    "",
    ...(configLine === undefined
      ? []
      : [
          `  constructor(private readonly rowConfig?: ${configType ?? "unknown"}) {`,
          "    super();",
          "  }",
          "",
        ]),
    `  ${isAsync ? "async " : ""}onInit(${ctxName}: RowContext): ${isAsync ? "Promise<void>" : "void"} {`,
    ...(configLine === undefined ? [] : [configLine]),
    ...indent(behaviorStatementLines),
    "  }",
  ];
  const behaviorText = [
    "/** 转换器生成的行为类（单例）：apply 的状态与行为提升为成员，不含 slots / locale 的注册声明。 */",
    "@Injectable()",
    `export class ${behaviorClassName}${providedContract === undefined ? "" : ` extends ${providedContract.className}`} implements OnInit {`,
    ...depsFields,
    ...faceLines,
    ...behaviorBody,
    "}",
  ].join("\n");
  const contributionText =
    contributionStatementLines.length === 0
      ? undefined
      : [
          "/** 转换器生成的贡献类（依赖行为单例）：声明式注册 slots / 工厂 / 标准源 / 字典。 */",
          "@Injectable()",
          `export class ${contributionClassName} implements OnInit {`,
          ...(contributionStatementLines.some((line) => line.includes("this.slots"))
            ? ["  private readonly slots = inject(SlotRegistrar);"]
            : []),
          ...(contributionStatementLines.some((line) => line.includes("this.locale"))
            ? ["  private readonly locale = inject(LocaleRegistrar);"]
            : []),
          `  private readonly behavior = inject(${behaviorClassName});`,
          "",
          `  onInit(${ctxName}: RowContext): void {`,
          ...indent(contributionStatementLines),
          "  }",
          "}",
        ].join("\n");
  const applyStatement = statements.find((item) => fieldNode(item, "declaration") === applyNode);
  const replaceRange = applyStatement === undefined ? rangeOf(applyNode) : rangeOf(applyStatement);
  edits.push({
    start: replaceRange.start,
    end: replaceRange.end,
    text: [
      behaviorText,
      ...seatTexts.flatMap((seat) => ["", seat]),
      ...(contributionText === undefined ? [] : ["", contributionText]),
    ].join("\n"),
  });
  // body 全文（上游保留的 import / 类型定义与生成的两类）：判断「这个符号要不要我们再 import」用。
  const bodyText = pruneTopLevelImports(
    applyEdits(input.source, [...importEdits, ...edits]),
    input.sourcePath,
  );
  const classImports: ImportTable = { bySpecifier: new Map() };
  const mechanism = input.mechanismSpecifier ?? "@morlay/zephyr-ui/contract";
  if (isNameUsed("SlotRegistrar", bodyText))
    addImport(classImports, { className: "SlotRegistrar", specifier: mechanism });
  if (seatTexts.length > 0) {
    addImport(classImports, { className: "Seat", specifier: mechanism });
    addImport(classImports, { className: "SlotSeat", specifier: mechanism });
    if (isNameUsed("StoreDecl", bodyText))
      addImport(classImports, { className: "StoreDecl", specifier: mechanism, typeOnly: true });
  }
  if (isNameUsed("LocaleRegistrar", bodyText))
    addImport(classImports, { className: "LocaleRegistrar", specifier: mechanism });
  for (const dep of [...deps].sort()) {
    const token = input.contracts[dep];
    if (token !== undefined) addImport(classImports, token);
  }
  const symbolPool: ConvertedSymbol[] = [
    ...Object.values(input.positions),
    ...Object.values(input.factories),
    ...Object.values(input.dictionaries),
    ...Object.values(input.contracts),
    ...Object.values(input.providedTypes ?? {}),
  ];
  const seenClassNames = new Set<string>();
  for (const symbol of symbolPool) {
    if (seenClassNames.has(symbol.className)) continue;
    if (!/^[A-Z][A-Za-z0-9_]*$/u.test(symbol.className)) continue;
    if (!isNameUsed(symbol.className, bodyText)) continue;
    if (isBoundInSource(symbol.className, bodyText)) continue;
    seenClassNames.add(symbol.className);
    addImport(classImports, symbol);
  }
  if (configLine !== undefined && input.configHelper !== undefined)
    addImport(classImports, input.configHelper);
  // 契约源码自带的 import（转发成员签名里的类型）一并带过来：已 import 过的名字不重复。
  if (input.contractSource !== undefined) {
    // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
    const contractFile = parseSync("contract.contract.client.ts", input.contractSource);
    for (const statement of fieldNodes(contractFile.program, "body")) {
      if (kindOf(statement) !== "ImportDeclaration") continue;
      const specifier = stringLiteralOf(fieldNode(statement, "source"));
      if (specifier === undefined) continue;
      const statementTypeOnly = fieldText(statement, "importKind") === "type";
      for (const spec of fieldNodes(statement, "specifiers")) {
        const local = nameOf(fieldNode(spec, "local")) ?? nameOf(spec);
        if (local === undefined) continue;
        const builtin =
          local === "inject" ||
          local === "Injectable" ||
          local === "RowContext" ||
          local === "OnInit";
        if (builtin) continue;
        // bodyText 里已经有这个名字的 import / 声明 → 不重复 import；没用到的不 import。
        if (isBoundInSource(local, bodyText)) continue;
        if (!isNameUsed(local, bodyText)) continue;
        addImport(classImports, {
          className: local,
          specifier,
          ...(statementTypeOnly || fieldText(spec, "importKind") === "type"
            ? { typeOnly: true as const }
            : {}),
        });
      }
    }
  }
  const header = [
    `// @generated by @local/contract-generator —— converted from ${input.upstream}/${input.sourcePath}`,
    "// do not edit —— 改上游或改转换器（devpackages/contract-generator/src/convert.ts）",
    removedModules.length === 0
      ? "// declare module 已由生成物承接"
      : `// declare module 已拆到生成物：${removedModules.join("、")}`,
    // 上游行为代码逐字保留：它自己的类型断言与 `.then` 形状不改写（改写会改变行为）。
    "/* oxlint-disable typescript/no-unsafe-type-assertion, promise/always-return -- 上游行为代码逐字保留 */",
  ].join("\n");
  const text = [
    header,
    // 别名 `RowContext`：上游入口常自带 `import type { Context } from '@deepseek-ai/cordis'`（同名会撞）。
    'import { inject, Injectable, type Context as RowContext, type OnInit } from "@morlay/zephyr";',
    ...renderImports(classImports),
    bodyText.trim().replace(/\n{3,}/gu, "\n\n"),
    "",
  ].join("\n\n");
  return {
    text,
    behaviorClassName,
    ...(contributionText === undefined ? {} : { contributionClassName }),
    removedModules,
    injected: [...new Set(injectNames)],
    registered: [...new Set(state.registered)],
  };
}
