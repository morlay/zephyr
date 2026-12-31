/**
 * dev 形态的客户端资源服务：**页面与本地文件归 vite，裸说明符归哪条链由插件判**。
 *
 * 判据是一条正向白名单（`Federation.dev.include`，默认 `@morlay/*`）：点名的包**当文件**逐文件走 vite（改它要
 * HMR）；**其余一律 prebundle**（`@client-modules/…`，我们自己的按包构建 + 落盘缓存）。vite 负责的仍是它
 * 最擅长的那些（转译、CJS→ESM、外置 require、共享 chunk、内容 hash 缓存、HMR），不掺和说明符的归属。
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Context } from "@morlay/zephyr";
import { traceOf } from "./trace.ts";
import { createServer, type ServerOptions, type ViteDevServer } from "vite";
import { clientModulesAlias, type NodeEnv } from "../federation/bundle.ts";
import { vanillaCssPlugins } from "../cordis-assets/vanilla-css.ts";
import { iconInlinePlugin } from "../cordis-assets/icon-inline.ts";
import { PLUGIN_STYLE_NAME } from "../cordis-assets/styles.ts";
import { dshClientPlugin } from "./vite-plugin.ts";
import { packageRootOf } from "./resolve.ts";
import { nodeStubEsmPathOf } from "./package-root.ts";
import { HMR_WS_PATH, ZEPHYR_BASE } from "./hmr-path.ts";

/** vite 期望的 http server 类型（`server.hmr.server`）：HMR 的 WebSocket 挂在它的 `upgrade` 上。 */
type HmrServer = NonNullable<
  Extract<NonNullable<ServerOptions["hmr"]>, { server?: unknown }>["server"]
>;

export interface ViteHandoff {
  /** 有没有挂 HMR（无端口形态没有同源的 http server 可挂，见 `hmr: false`）——页面决定要不要注入客户端。 */
  hmr: boolean;
  /**
   * vite 的文件监听器（`change` / `add` / `unlink`）。
   *
   * 开发态的**服务端** HMR 靠它感知源码变化；客户端那半由 vite 自己热更，不用我们管。
   */
  watcher?:
    | {
        on(event: string, listener: (file: string) => void): unknown;
        off(event: string, listener: (file: string) => void): unknown;
      }
    | undefined;
  /** 把 `/plugins/*` 的请求交给 vite（返回 true 表示它接管了）。 */
  serve: (req: IncomingMessage, res: ServerResponse) => boolean;
  /** 让 vite 渲染一份 HTML（插件的 `transformIndexHtml` 会在这里注入入口 script）。 */
  transformHtml: (html: string) => Promise<string>;
  /**
   * 关掉这个 dev server：文件监听、HMR 的 WebSocket、以及 vite 自己的子进程一起收。
   *
   * 不关的后果不是「内存多一点」：这些句柄让事件循环永远不空，`zephyr dev` 收尾后进程还在，
   * 只能靠 `process.exit(0)` 强退（见 `zephyr-dev/.agents/adrs` 的 dev 句柄决定）。
   */
  close: () => Promise<void>;
}

/**
 * vite 8 的 HMR WebSocket 运行时是 `ws` 包的 `Server`：类型层只导出了 HMR 通道面
 * （`on`/`off`/`send`），没有 `handleUpgrade`/`emit('connection')` 这两个 `ws` 的成员。
 * `server.ws` 的运行时值就是它，所以这里按 `ws` 的最小面断言一次。
 */
/** `startViteDev` 的选项（handoff 那一层按它拼，不再用「先拼对象再断言成参数类型」的写法）。 */
export interface ViteDevOptions {
  repoRoot: string;
  /**
   * vite 的缓存目录（`AppEnv.cacheDirOf("vite")`）：不放 `repoRoot/node_modules/.vite`——
   * 打包形态的 `repoRoot` 是安装包里的只读闭包，写不进去。
   */
  cacheDir: string;
  /** 页面与入口所在目录（`AppEnv.appBootDir`：应用自己的 `src/client`）。 */
  appRoot: string;
  base: string;
  /**
   * **当文件**的包名（glob，如 `@morlay/*`）：命中走 vite 逐文件（改它要 HMR）；其余一律 prebundle
   * （见 {@link ClientPluginOptions.devFiles}）。
   */
  devFiles?: readonly string[];
  /**
   * 页面模块里的 `process.env.NODE_ENV`（vite 的 `define`）：与预打包产物同一份
   * （`Federation.config.nodeEnv`：打包形态 `production`、dev 形态 `development`）。
   */
  nodeEnv?: NodeEnv;
  /** 裸说明符 → 联邦地址（三方与"非开发模块"都由它接管，见 `ClientPluginOptions.depsUrl`）。 */
  depsUrl: (specifier: string, importer?: string) => Promise<string | undefined>;
  /**
   * 客户端 HMR：`false` 时**不挂** HMR 的 WebSocket（`server.hmr = false`），页面也不该注入客户端。
   * 缺省开。
   */
  hmr?: boolean;
  /** 宿主进程的 http server：HMR 的 WebSocket 要挂在它的 `upgrade` 上。 */
  httpServer?: HmrServer | undefined;
  /** 页面所在的端口（配置值）：`address()` 在 listen 完成前是 null，不能靠它推。 */
  pagePort?: number | undefined;
}

/** 一次 HMR 握手：交给 vite 的 ws 服务完成升级，再按 `ws` 的约定把新连接接回它的 connection 事件。 */
export async function startViteDev(ctx: Context, options: ViteDevOptions): Promise<ViteHandoff> {
  const trace = traceOf(ctx, "vite");
  const { repoRoot, base } = options;
  /**
   * 页面与入口所在的真实目录（vite 的 root）。
   *
   * 按**本包自己的位置**推，不从 `repoRoot` 拼：打包形态下 `repoRoot` 是 profile 目录
   * （数据根下的装配目录），从它拼出的 `packages/client/…/app-boot` 并不存在——vite 的 root
   * 一空，`/index.html` 404、入口也转译不了，页面就只剩一具空壳。这条事实与 `index.ts` 的 `appRoot`
   * 同源（那里也从包根推）。
   */
  // vite 的 root = **应用**的 client 目录（入口归应用）；由装配面经 `AppEnv.appBootDir` 传进来。
  const appRoot = options.appRoot;
  /** 页面所在的端口（HMR 的 WebSocket 必须与页面**同源同端口**，否则客户端连不上）。 */
  const pagePort = ((): number | undefined => {
    if (options.pagePort !== undefined) return options.pagePort;
    const address = options.httpServer?.address();
    if (address !== null && address !== undefined && typeof address === "object")
      return address.port;
    // 不读运行期环境变量：端口只有两个显式来源（`pagePort` 或已 listen 的 http server）。
    return undefined;
  })();
  // **当前**实例：vite 自己 `restart()` 后会建一个新 server，插件的 `configureServer` 再回调过来。
  // 不跟这个引用的话，重启之后路由还指着已关闭的旧实例（请求开始成片失败，宿主也可能因此退出）。
  let current: ViteDevServer | undefined;
  // `.css.ts` 虚拟模块 → 它的真实依赖文件（HMR 失效用：虚拟 id 不在 vite 的文件图里，改动要靠这张表回连）。
  const vanillaWatch = new Map<string, readonly string[]>();
  /**
   * 页面模块的形态（`Federation.config.nodeEnv`：打包形态 `production`、dev 形态 `development`）。
   *
   * **`define` 与 JSX 运行时必须是同一份**：vite 默认按「serve 不是生产」给 `oxc.jsx.development = true`，
   * 那份 `jsxDEV` 只有在预打包的 `jsx-dev-runtime.js` 也是 development 时才存在——nodeEnv 是
   * production 时它按 `process.env.NODE_ENV` 选到了 `jsx-dev-runtime.production.js`（`jsxDEV` 是
   * `undefined`），浏览器一句 `_jsxDEV is not a function`，整页白屏。
   */
  const nodeEnv = options.nodeEnv ?? process.env["NODE_ENV"] ?? "development";
  const server: ViteDevServer = await createServer({
    // **root 收在 app-boot**：仓库里的源码都在 root 之外，vite 因此只能用 `/@fs/<绝对路径>` 引用它们
    // ——URL 空间只剩 `@` 前缀（`@/…`、`@client-modules/…`、`/@fs/…`、`/@id/…`、`/@vite/…`），不会有
    // 裸的 `/packages/…`、`/vendor/…` 混进来。页面与入口就是这个目录里的两个文件。
    root: appRoot,
    // **base 就是对外的那层前缀** `/_zephyr/`：vite 自己会把 root 内文件的相对引用、`/@fs`、`/@vite`、
    // `/@id` 都写成带 base 的地址（浏览器只看得到一个前缀），入站也由 vite 的 base 中间件自己剥掉，
    // 我们不再做文本级重写（那会把正则字面量里的 `/@vite` 也改掉）。
    base: ZEPHYR_BASE,
    // 浏览器没有 `process`：客户端半常读 `process.env.NODE_ENV`（上游 client 打包也做同样的替换）。
    define: {
      "process.env.NODE_ENV": JSON.stringify(nodeEnv),
      "process.env": "{ env: {} }",
      // 裸 `process` 同样要给空壳（逐文件服务的源码里也会读它）。
      process: "{ env: {} }",
      // vite 8 的客户端脚本（`/@vite/client`）读这两个注入的全局；不给自己 define 就会
      // `ReferenceError: __DEFINES__ is not defined`。
      __DEFINES__: "{}",
    },
    publicDir: false,
    // **不做 history fallback**（`spa` 会把没解析出来的路径静默回一份 index.html）：请求都在 `@` 前缀
    // 的 URL 空间里（`@/…`、`@client-modules/…`、`/@fs/…`），谁没解析出来就该**当场 404**——否则浏览器
    // 把 HTML 当模块执行，报出来的是一堆看不懂的错，而真正没命中的那个 URL 连线索都没有。
    appType: "mpa",
    // 缓存目录用默认的 `node_modules/.vite`：跨进程、跨 profile 共用一份，不按进程隔离。
    // **不读也不监听配置文件**：配置全是内联的（下面这些字段）。默认它会在 root 下找 `vite.config.*`
    // 并 watch，改动就 `restart()` 自己——而这个 dev server 跑在 dsh 宿主进程里，重启会连带把整条
    // 服务拖下水。关掉这条路径。
    configFile: false,
    // 装饰器：装配面（`@Module` / `@Injectable`）是 **legacy** 装饰器；vite 8 的转译走 oxc，
    // `decorator.legacy` 打开它（默认不转，语法会原样留在浏览器里 → `Unexpected token 'export'`）。
    oxc: {
      target: "esnext",
      decorator: { legacy: true },
      // **JSX 运行时跟 nodeEnv 走**（理由见 `nodeEnv`）：production 出 `react/jsx-runtime` 的
      // `jsx`/`jsxs`（不依赖 `jsxDEV`），其余出 `jsx-dev-runtime` 的 `jsxDEV`——与预打包产物同一份。
      jsx: { development: nodeEnv !== "production" },
    },
    // 服务的工作目录（vite 的 `cacheDir`/`fs.allow` 都以它与本 root 为基准）：显式传，别让它取进程 cwd
    // ——宿主可能从任意目录起。
    cacheDir: options.cacheDir,
    resolve: {
      // `@/…` → 仓库根、`node:*` → 求值安全的空替身（与联邦构建同一套约定，替身形态见 `src/node-stub/`）。
      alias: clientModulesAlias({
        repoRoot,
        nodeStub: nodeStubEsmPathOf(),
      }),
    },
    server: {
      middlewareMode: true,
      // **关掉预转换**：vite 会对模块的静态 import 递归预热（`transformRequest`），而我们的联邦地址是
      // **外部** URL（由自己的路由按请求预编译）——它照样去 load，于是日志里一串
      // `Pre-transform error: Failed to load url /_zephyr/@modules/…`。预热换来的并行度不值得这份噪音。
      preTransformRequests: false,
      // HMR 的 WebSocket：**路径专有**（避免与上游自身的 upgrade 路由抢），**端口与页面一致**（客户端连的
      // 就是页面这个端口）。**把 `server.ws.server` 交给 vite**：它的 `createWebSocketServer` 会在宿主 server
      // 上挂 `upgrade` 监听，自己做 `sec-websocket-protocol: vite-hmr` 与 path 的匹配（`shouldHandle`）。
      // 我们**不再**自己接 `/_zephyr/hmr` 的 upgrade：Vite 的 channel 是 `NormalizedHotChannel`，没有 `handleUpgrade`
      // （真正的 `wss` 是 vite 内部的 `noServer` 实例），自己转一次只会把 socket 断掉。
      // vite 8 把这一组选项从 `server.hmr.*` 搬到 `server.ws.*`（旧位仍兼容但会打废弃警告，见仓库的 lint 门）。
      // 关掉客户端 HMR 时 **显式给 `hmr: false`**：vite 据此不建 ws。页面那边的 `/@vite/client`
      // 由 `ClientAssets.hmr` 决定（见 `ServeDefault.replyPage`），不靠 vite 的 `transformIndexHtml`。
      ...(options.hmr === false ? { hmr: false } : {}),
      ...(options.hmr === false || options.httpServer === undefined
        ? {}
        : {
            ws: {
              server: options.httpServer,
              // 相对 `base` 的写法：vite 用 `path.posix.join(base, path)` 拼成 `/_zephyr/hmr`（与 upgrade 路由同值）。
              path: HMR_WS_PATH,
              ...(pagePort === undefined ? {} : { clientPort: pagePort }),
            },
          }),
      // 仓库源码都在 root（app-boot）之外：`/@fs/<绝对路径>` 要能读到，allow 里放仓库根。
      fs: { strict: false, allow: [repoRoot, appRoot] },
    },
    // **vite 的依赖优化器整个关掉**：每个裸说明符归哪条链，插件已经逐个答了（当文件名单 → 源码文件；
    // 其余 → 联邦地址 `@client-modules/…`）。这里再打一份只多出第三条链——同一个包两份实例
    // （`.vite/deps/react.js` 与我们的那份并存，hook 分发报 `Invalid hook call`），外加一次全仓扫描：
    // 扫描器会去解析行清单（**虚拟模块**）里写的包名，按 `package.json` 的去向落到工作区解析面上，报
    // `Cannot find package … imported from …/package.json`（上游 workspace 内部包只存在于 vendor / 闭包）。
    // `noDiscovery: true` + 空 `include` 就是"不预打包任何东西"；`disabled` 那个字段 vite 已移除。
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [
      dshClientPlugin({
        devFiles: options.devFiles ?? [],
        repoRoot,
        depsUrl: options.depsUrl,
        onServer: (devServer) => {
          current = devServer;
        },
      }),
      // `.css.ts`（vanilla-extract）：与联邦 / 单包构建同一份编译与注入（见 cordis-assets/vanilla-css.ts）。
      // 排在 dshClientPlugin 之后：相对说明符由它放行（`return null`）后才轮到这两个。
      ...vanillaCssPlugins({
        name: PLUGIN_STYLE_NAME,
        onWatch: (virtualId, files) => {
          vanillaWatch.set(virtualId, files);
        },
      }),
      // 图标包（`lucide-react` / `simple-icons`）：具名导入换成同文件内联定义（与联邦 / 单包构建同一份，
      // 见 cordis-assets/icon-inline.ts）——产物里没有这两个包的模块请求。
      iconInlinePlugin({ root: repoRoot }),
      {
        // 改了 `.css.ts`（或被它 bundle 的 theme 源）→ 失效对应虚拟模块并推 HMR。
        name: "dsh-vanilla-css-hmr",
        handleHotUpdate({ file, server: devServer }) {
          for (const [virtualId, files] of vanillaWatch) {
            if (!files.includes(file)) continue;
            const module = devServer.moduleGraph.getModuleById(virtualId);
            if (module === undefined) continue;
            devServer.moduleGraph.invalidateModule(module);
            return [module];
          }
          return undefined;
        },
      },
    ],
  });
  current = server;
  ctx.logger.info("client-modules: vite dev server 就绪（root=%s）", repoRoot);
  const serve = (req: IncomingMessage, res: ServerResponse): boolean => {
    // 到这里说明 host 那边的路由（`/plugins/*` 等）已经先处理过了：**其余全交给 vite**——
    // 它要服务的形态很多（虚拟模块 `/@id`、取文件 `/@fs`、预打包 `/node_modules/.vite/deps`、HMR 通道），
    // 白名单只会不断漏。
    // 单次请求出错不该把宿主带走：vite 的 middlewares 里任何未捕获异常都只记一条 500。
    try {
      // 访问日志的 home 是 `WebServer`（每个请求一行），这层不再自己打。
      (current ?? server).middlewares(req, res, () => {
        // vite 没接住：留下线索（桌面形态经自定义协议进来，请求形态与 http 不同，这条日志能立刻定位）。
        trace("miss %s %s", req.method ?? "", req.url ?? "");
        if (!res.headersSent) res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        if (!res.writableEnded) res.end("client-modules: vite 没有这条路由\n");
      });
    } catch (error) {
      ctx.logger.error(error);
      if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      if (!res.writableEnded) res.end(`dev-client: vite 处理失败：${String(error)}\n`);
    }
    return true;
  };
  return {
    serve,
    // **当前**实例：vite 自己 `restart()` 后是新 server，关旧的等于没关（旧的那个还在跑）。
    close: async () => {
      await (current ?? server).close();
    },
    transformHtml: async (html: string) => await server.transformIndexHtml(`${base}/`, html),
    // 通道真挂着才算有 HMR：关掉开关与没有同源 http server 是同一件事（页面都不该注入客户端）。
    hmr: options.hmr !== false && options.httpServer !== undefined,
    // `ViteDevServer` 的 `restart()` 会换实例：用 getter 现取，不然拿到的是旧的那个。
    get watcher(): NonNullable<ViteHandoff["watcher"]> | undefined {
      // chokidar 的 `FSWatcher` 直接满足契约里那个最小面（`on` / `off` 带事件名）。
      return server.watcher;
    },
  };
}

/** 包根解析用（`packageRootOf` 在这里只用一次，便于将来换成 vite 的 resolver）。 */
export { packageRootOf };
