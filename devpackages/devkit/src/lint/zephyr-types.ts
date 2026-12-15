// oxlint 插件：**类型面的一条规则**（全仓 `packages/**` 与 `apps/**` 生效，与域无关——它咬的是语言用法）。
//
// 规则：`no-module-augmentation` —— 禁止 `declare module "<非通配模块>"`。
//
// 为什么是 lint：`declare module "<包>"` 是**往别人的接口里合并成员**——被合并的那一份看不见这个成员，
// 上游加 / 删一个成员时它不会红，读的人还以为成员住在它声明的地方。能机械检查的规则必须做成工具，
// 而检查点在写代码那一刻：写下去就红。
//
// 例外只有一类：**通配模块声明**（`declare module "*.css"` / `declare module "*.module.css"`）。
// 它声明的不是某个已存在的模块，而是「一类文件的形状」（样式表的副作用导入要给 tsc 一个落点），
// 没有「别人的接口」可合并。
//
// 判据的 home 是 `.agents/standards/TYPES_AND_TOKENS.md` 的「类型」。
//
// 本文件是 `.ts`：`pnpm-workspace.yaml` 的 `nodeOptions: --import @oxc-node/core/register`
// 给所有 node 进程（含 oxlint 加载 JS 插件时起的那个）挂了 TS 转译。

/** 一条违规（oxlint 的 lint 消息面，只写用到的字段）。 */
interface Report {
  readonly node: unknown;
  readonly message: string;
}

/** oxlint 传进来的上下文（只声明用到的那几个成员）。 */
interface RuleContext {
  report(descriptor: Report): void;
}

/** ESTree 节点的最小面（判据只读 `id` 的字面量，不依赖完整 AST 类型）。 */
interface Node {
  readonly type?: string;
  /** `TSModuleDeclaration.id`（模块名或命名空间名）。 */
  readonly id?: Node;
  readonly value?: unknown;
}

/**
 * `declare module "<名字>"` 的那个名字。
 *
 * 只看**字符串字面量** `id`：命名空间声明（`namespace X {}`）与 `declare global {}` 的 `id` 是标识符，
 * 不是这条判据咬的形态（前者由 `typescript/no-namespace` 挡，后者是全局作用域的事）。
 * @param node - `TSModuleDeclaration` 节点。
 * @returns 模块名；`id` 不是字符串字面量时 `undefined`。
 */
function moduleNameOf(node: Node): string | undefined {
  const id = node.id;
  if (id?.type !== "Literal" || typeof id.value !== "string") return undefined;
  return id.value;
}

/**
 * 通配模块声明（`*.css` / `*.module.css`）：声明的是一类文件的形状，不是往别人的接口里合并成员。
 * @param name - `declare module "<name>"` 的名字。
 * @returns 是通配模块时为 true。
 */
function isWildcardModule(name: string): boolean {
  return name.includes("*");
}

/** 插件对象。 */
export default {
  meta: { name: "zephyr-types" },
  rules: {
    "no-module-augmentation": {
      meta: {
        type: "problem",
        docs: {
          description: '禁止 `declare module "<非通配模块>"`（往别人的接口里合并成员）',
        },
      },
      create(context: RuleContext) {
        return {
          TSModuleDeclaration(node: Node): void {
            const name = moduleNameOf(node);
            if (name === undefined || isWildcardModule(name)) return;
            context.report({
              node,
              message:
                '`declare module "' +
                name +
                '"` 是往别人的接口里合并成员：被合并的那一份声明里看不见这个成员，' +
                "上游加 / 删成员时它不会红，读的人还以为成员住在它声明的地方。\n" +
                "  自己需要的形状在本文件显式声明（`type X = …` / 局部 `interface`），别合并进别人的接口；" +
                "要贴着上游的面写就用双向守卫（`AssertCovered<上游面, 契约>`）。\n" +
                "  唯一例外是通配模块声明（`declare module \"*.css\"` 这类）：那声明的是一类文件的形状。" +
                "（判据：`.agents/standards/TYPES_AND_TOKENS.md` 的「类型」）",
            });
          },
        };
      },
    },
  },
};
