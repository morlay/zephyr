// client 半的**模块表规则**（纯常量与纯函数，零构建期依赖）：哪些说明符留给平台/模块表、哪些内联、
// 哪些是禁止的形态。`build/cordis-client.ts`（打包）与 `audit/client-half.ts`（判据）都从这里读——
// **这一份是唯一 home**：名单一分为二，打包与判据就会各说各的。

// 平台 baseline：shell 种进冻结模块表的键（与上游 `PLATFORM_MODULES` 逐项一致）。
// **精确 specifier**：模块表按精确键解析，子路径既不能被它应答、也不该被内联（会造出第二份身份）。
export const CLIENT_BASELINE: readonly string[] = [
  "react",
  "react/jsx-runtime",
  "react-dom",
  "react-dom/client",
  "zod",
  "@tanstack/react-virtual",
  "@deepseek-ai/cordis",
  "@deepseek-ai/dsh-client-store",
  "@deepseek-ai/dsh-client-ui-slots",
  "@deepseek-ai/dsh-client-ui-primitives",
  "@deepseek-ai/dsh-client-ui-dockkit",
  // 上面三个包在 0.2.3-alpha.3 把 **client 面搬到了 `/client`**（包根只剩一个空 `apply` 的宿主桩），
  // 所以「从包根导入」不再是这些符号的答案：子路径 `…/client` 本身就是模块表的一个键（上游也是这么外置的，
  // 它对所有裸说明符一律 external）。漏掉这三行，凡引到它们 client 面的 bundle 都会在 external 判定里被拒。
  "@deepseek-ai/dsh-client-ui-slots/client",
  "@deepseek-ai/dsh-client-ui-primitives/client",
  "@deepseek-ai/dsh-client-ui-dockkit/client",
];

/**
 * 转译器**注入**进来的运行时 helper 包：rolldown 的 oxc 把 legacy 装饰器降级成
 * `@oxc-project/runtime/helpers/decorate` 这条 import，源码里一个字都没有。
 *
 * 它不是源码的依赖，所以发布包**不该**声明它——声明一份就得跟着 rolldown 的 oxc 版本线走，
 * 装到严格 `node_modules` 里还解析不到（我们的包一个都没装它）。构建期把它排除在外置之外：
 * rolldown 把 helper 的内联源直接写进产物（产物里只剩一行 `function __decorate(…)`）。
 * 判据：`just audit` 的「client 半」逐包判据（`packages/boot/dsh-oxc-node` 是唯一例外，它自己就是
 * TS 运行时入口，见 `src/audit/client-half.ts`）。
 */
export const INJECTED_RUNTIME: readonly string[] = ["@oxc-project/runtime"];

// 「契约层」：可安全内联的纯函数 / 线格式模块——没有需要跨插件共享的运行时身份（无单例、Symbol、
// instanceof 判定）；名单与上游 client 构建的 `INLINE_SAFE` 对齐（这些包没有模块表条目），上游另列的
// `VENDORED_LIBRARY`（cosmokit / schemastery / cordis-plugin-timer，rescope 进来的框架库）我们也并进这份，
// 本门只有一个判据、不再分两个常量。
export const INLINE_SAFE =
  /^(?:@deepseek-ai\/dsh-(?:error|file-reference|fs-patch|session|llm|tools|brand|official-bundles|deque|output-retention|typert-protocol|util-crypto|util-text-search|util-text-secrets|util-code-language|util-time|util-values|util-workspace-path)(?:\/|$)|@deepseek-ai\/dsh-util-file-drag$|@deepseek-ai\/dsh-token-meter\/client$|@deepseek-ai\/dsh-commands\/builtin$|@deepseek-ai\/dsh-native-command\/types$|@deepseek-ai\/dsh-host-open-in-app\/shared$|@deepseek-ai\/dsh-plugin-manager\/(?:catalog|grammar|registry)$|@deepseek-ai\/dsh-plugin-market-index\/source$|@deepseek-ai\/dsh-agent-preset-registry\/display$|@deepseek-ai\/dsh-api-workspace-controller\/default-workspace$|@deepseek-ai\/dsh-api-session-controller\/client\/directories$|@deepseek-ai\/dsh-spill-policy\/notice$|@deepseek-ai\/dsh-session-reference\/grammar$|@deepseek-ai\/(?:cosmokit|schemastery)(?:\/|$)|@deepseek-ai\/cordis-plugin-timer$)/;

/**
 * 这个 id 在不在外置名单里（精确匹配或正则）。
 * @param id - 模块 id。
 * @param externals - 外置名单。
 */
function isExternal(id: string, externals: readonly (string | RegExp)[]): boolean {
  return externals.some((entry) => (typeof entry === "string" ? id === entry : entry.test(id)));
}

/**
 * 判断一个模块是否留给平台/模块表（其余一律内联）。只信**显式列表**（baseline + 调用方给的行集）：
 * 「所有 `@deepseek-ai/*` 都是 client 行」的兜底会把 `.../remote`、`/display` 这类子路径也送进模块表，
 * 而模块表只按行条目注册——那些子路径在浏览器里 `require` 不到，整行会加载失败。
 * @param id - 模块 id。
 * @param externals - 外置名单（baseline + `dsh.client.external` + 调用方追加）。
 */
export function isClientExternal(id: string, externals: readonly (string | RegExp)[]): boolean {
  if (!isExternal(id, externals)) return false;
  // 契约层内联：这些包没有模块表条目（即便名单里出现同名）。
  return !INLINE_SAFE.test(id);
}

/**
 * baseline 模块的**子路径**（自身不是 baseline 键的才算）：模块表应答不了，内联又会和第二份身份打架。
 * @param id - 模块 id。
 * @returns 命中的 baseline 键；不是子路径时 `undefined`。
 */
export function platformSubpathOf(id: string): string | undefined {
  if (CLIENT_BASELINE.includes(id)) return undefined;
  return CLIENT_BASELINE.find((name) => id.startsWith(`${name}/`));
}
