// 前端路由空间：**对外一律 `/_zephyr/`**——vite 的 `base` 就是它（root 内引用、`/@fs`、`/@vite`、`/@id` 都由
// vite 自己拼上前缀，正文不做文本改写）；`/_zephyr/@modules` 是联邦产物、`/_zephyr/hmr` 是 HMR 的 WebSocket、
// 页面里的入口 script 注入成 `/_zephyr/@fs/<bootDir>/<entry>`（见 `http/serve.service.ts` 的 `replyPage`）。
//
// 这些都是**开发运行时的事实**：前缀由它注册路由（`ClientModulesDefault`）、HMR 路径由它挂 upgrade、
// 联邦地址由它产出。`zephyr-app` 不认识它们——运行时只认「前端资产怎么出」这条空契约（`ClientAssets`）。
export const ZEPHYR_PREFIX = "/_zephyr";

/** vite 的 `base`：对外那层前缀（带尾斜杠）——vite 用它拼自己产出的每个地址。 */
export const ZEPHYR_BASE = `${ZEPHYR_PREFIX}/`;

/** HMR 的 WebSocket 路径（浏览器与 upgrade 路由看到的完整路径）。 */
export const HMR_PATH = `${ZEPHYR_PREFIX}/hmr`;

/** HMR 的 ws 路径在 vite 那边的写法（相对 `base`）：vite 用 `path.posix.join(base, path)` 拼回 `/_zephyr/hmr`。 */
export const HMR_WS_PATH = "hmr";

/** 联邦（client-modules）资源的 URL 前缀。 */
export const FEDERATION_PREFIX = `${ZEPHYR_PREFIX}/@modules`;

/** vite 自己的那几个命名空间。 */
const VITE_NAMESPACES = ["@vite", "@fs", "@id", "@react-refresh"] as const;

/**
 * 去掉对外前缀（`base`）：vite 给每个以 `/` 开头的地址再拼一次 `base`，所以交给 vite 的地址要先剥掉它，
 * 否则 `/_zephyr/@modules/…` 会变成 `/_zephyr/_zephyr/@modules/…`。
 * @param url - 带 base 的地址（`/_zephyr/…`）。
 * @returns 不带 base 的地址（`/…`）。
 */
export function stripZephyrBase(url: string): string {
  return url.startsWith(ZEPHYR_BASE) ? `/${url.slice(ZEPHYR_BASE.length)}` : url;
}

/**
 * 剥 vite 的命名空间前缀：`/_zephyr/@fs/…` → `/@fs/…`（不剥 `/_zephyr/@modules`——那是我们的联邦资源）。
 * 用在入站归一（`redirectNodeModules` 认 `/_zephyr/@fs/…` 与 `/@fs/…` 两种写法）与用例里。
 * @param url - 请求路径。
 * @returns 不带 `/_zephyr` 的 vite 命名空间路径（其它路径原样）。
 */
export function stripZephyrPrefix(url: string): string {
  for (const namespace of VITE_NAMESPACES) {
    const prefixed = `${ZEPHYR_PREFIX}/${namespace}`;
    if (url === prefixed || url.startsWith(`${prefixed}/`) || url.startsWith(`${prefixed}?`)) {
      return url.slice(ZEPHYR_PREFIX.length);
    }
  }
  return url;
}
