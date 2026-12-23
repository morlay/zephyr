// 生产态的页面兜底：**只做静态投递**。
//
// 它是 dev 的 `ServeDefault`（在开发运行时那个包，要认 vite 的 URL 空间）在生产形态的对应物：
// 不认 `/@fs`、不认 `/@vite/client`、不认识联邦的按请求构建——那些全是开发态的事。
// 兜底顺序：`/.well-known/` 空应答 → 仓库路径 404 → 资产（静态目录）→ 例外前缀 404 →
// 末段带 `.` 的 404 → 其余 GET / HEAD 回页面骨架（`/index.html` 回页面）→ 别的方法 404。
//
// 它注册在 `WebServer` 上（生产态没有开发运行时的那条路由装配）：
// prefix `/_zephyr/@modules` + fallback。
import type { IncomingMessage, ServerResponse } from "node:http";
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import { CLIENT_MODULES_PREFIX, ClientAssets } from "@morlay/zephyr-app/contract";
import { WebServer } from "@morlay/zephyr-app/contract";

/** 仓库路径（打包形态下不存在，放过去只会让人在几百条请求里猜）。 */
const REPO_PATH = /^\/(?:packages|vendor|apps|devpackages|node_modules)(?:\/|$)/u;

/** 例外前缀：这些段下的路径不走页面兜底（`/api` 是 REST 面，`/_zephyr` 是联邦与 HMR 的地址空间）。 */
const EXCEPTION_PREFIXES = ["/api", "/_zephyr"] as const;

/**
 * 路径是不是在例外前缀之下（按段相等：`/apix` 不算 `/api` 下）。
 * @param path - 已去掉 query 的路径。
 * @returns 是不是例外前缀下的路径。
 */
function isExceptionPath(path: string): boolean {
  return EXCEPTION_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/**
 * 末段带 `.`：这条路径看起来是一个文件（`/foo.json`、`/a/b.js`），不是页面地址。
 * @param path - 已去掉 query 的路径。
 * @returns 末段有没有 `.`。
 */
function lastSegmentHasDot(path: string): boolean {
  return path.slice(path.lastIndexOf("/") + 1).includes(".");
}

@Injectable()
export class ServeStatic implements OnInit, OnDispose {
  private readonly assets = inject(ClientAssets);

  private readonly webServer = inject(WebServer);

  private dispose: (() => Promise<void>) | undefined;

  /**
   * 接上宿主的两条路由。
   * @param _ctx - 本行上下文（未使用）。
   */
  onInit(_ctx: Context): void {
    const disposePrefix = this.webServer.register({
      kind: "prefix",
      path: CLIENT_MODULES_PREFIX,
      handler: (req, res) => this.reply(req, res),
    });
    const disposeFallback = this.webServer.registerFallback((req, res) => this.reply(req, res));
    this.dispose = async () => {
      disposeFallback();
      disposePrefix();
    };
  }

  /** 撤路由。 */
  onDispose(): Promise<void> {
    const dispose = this.dispose;
    this.dispose = undefined;
    return dispose?.() ?? Promise.resolve();
  }

  /**
   * 一个请求：例外前缀与文件形态之外，GET / HEAD 回页面骨架。
   * @param req - 进来的请求。
   * @param res - 应答的对象。
   */
  async reply(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // 桌面形态的请求可能带完整 URL（自定义协议）：先归一成路径。
    if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(req.url ?? "")) {
      req.url = new URL(req.url ?? "").pathname;
    }
    const path = (req.url ?? "/").split("?")[0] ?? "/";
    if (path.startsWith("/.well-known/")) {
      res.writeHead(204);
      res.end();
      return;
    }
    if (REPO_PATH.test(path)) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("这是仓库里的路径（打包形态下不存在）\n");
      return;
    }
    // 例外前缀**先判**：它们不归页面兜底——`/_zephyr` 的联邦资产（`/_zephyr/@modules/*`）仍由资产投递，
    // 投不到就 404（`/api` 的 REST 面由 `Connection` 的前缀路由接，到这里的 `/api/...` 就没有归属）。
    if (isExceptionPath(path)) {
      if (await this.assets.serve(req, res)) return;
      this.notFound(res);
      return;
    }
    // 资产（静态目录的 URL ↔ 文件）：命中就回文件（`/index.html` 也走这里）。
    if (await this.assets.serve(req, res)) return;
    // 末段带 `.` 的看起来是文件：资产里没有就 404（`/index.html` 是页面骨架自己，除外）。
    if (path !== "/index.html" && lastSegmentHasDot(path)) {
      this.notFound(res);
      return;
    }
    // 其余：GET / HEAD 回页面骨架；别的方法（POST 一类）没有页面可回。
    if (req.method !== "GET" && req.method !== "HEAD") {
      this.notFound(res);
      return;
    }
    await this.replyPage(req, res);
  }

  /**
   * 资产里没有这条路由：一行 404。
   * @param res - 应答的对象。
   */
  private notFound(res: ServerResponse): void {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("client_modules: 前端资产没有这条路由\n");
  }

  /**
   * 页面骨架：读静态目录里的 `index.html`（入口地址在构建期就写好了，运行期不再改写）。
   * @param req - 进来的请求。
   * @param res - 应答的对象。
   */
  private async replyPage(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // 走 `ClientAssets` 的同一套地址规则：`/` 就是静态目录里的 `index.html`。
    req.url = "/index.html";
    if (await this.assets.serve(req, res)) return;
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("client_modules: 缺 index.html（先跑 zephyr build）\n");
  }
}
