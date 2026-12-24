// 兜底：页面由我们自己出（注入 HMR），vite 的 URL 空间交给 vite，其余按例外前缀与文件形态筛。
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { inject, Injectable, Logger, type Context, type OnInit } from "@morlay/zephyr";
import { AppEnv, ClientAssets } from "@morlay/zephyr-app";
import { Federation } from "../federation/federation.contract.ts";
import { callableOf } from "../shape.ts";
import { appBootDirOf } from "../internal/package-root.ts";
import { ZEPHYR_PREFIX, stripZephyrPrefix } from "../internal/hmr-path.ts";
import { globToRegExp, isDevFile } from "../rows/dev-files.ts";
import { WebServe } from "./serve.contract.ts";

/** 仓库路径（打包形态下不存在，放过去只会让人在几百条请求里猜）。 */
const REPO_PATH = /^\/(?:packages|vendor|apps|devpackages|node_modules)(?:\/|$)/u;

/** 例外前缀：这些段下的路径不走页面兜底（`/api` 是 REST 面，`/_zephyr` 是联邦、HMR 与 vite URL 的空间）。 */
const EXCEPTION_PREFIXES = ["/api", "/_zephyr"] as const;

/**
 * 页面里的本地入口 script：`type="module"` 且 `src` 是相对路径（`./app-boot.ts`）。
 * 与打包链 `writePage`（`build/compile.ts`）同一条**宽规则**：不看它原来指向哪个文件。
 */
const LOCAL_ENTRY_SCRIPT = /(<script\b[^>]*\btype="module"[^>]*\bsrc=")(\.{1,2}\/[^"]*)(")/u;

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
export class ServeDefault extends WebServe implements OnInit {
  private readonly appEnv = inject(AppEnv);

  private readonly assets = inject(ClientAssets);

  private readonly federation = inject(Federation);

  private readonly logger = inject(Logger);

  /**
   * 页面骨架所在的目录（应用的 `src/client`）：开发态的页面事实，运行时契约里没有它。
   *
   * getter 而不是字段：字段初始化器在注入就位**之前**跑，`this.appEnv` 那时还是空。
   * @returns 页面目录的绝对路径。
   */
  private get bootDir(): string {
    return appBootDirOf(this.appEnv.values.profileDir);
  }

  /** 页面响应的前置认证（host 的 `connection.authorizeIndex`，负责下发浏览器 cookie）。 */
  private authorizeIndex: ((req: IncomingMessage, res: ServerResponse) => boolean) | undefined;

  /**
   * 接上 host 侧 `connection.authorizeIndex`（上游 `HostConnectionService`）。
   *
   * 页面响应必须下发浏览器 cookie：否则 `/api/remote.mux` 的 upgrade 会被
   * `admitConnection` 判 401（表现为 WebSocket 永久 CONNECTING、列表永远空）。
   * 上游在 `frontend-static` 里做这件事；我们的页面由 vite 出，所以在这里接。
   * @param ctx - 本行上下文。
   */
  onInit(ctx: Context): void {
    // 按名字读（例外见 `.agents/standards/HOW_TO_WRITE.md`「禁止按名字读服务」第 6 条：晚绑定 + host 侧才有的成员）。
    // 名字是我们自己的派生名：宿主面契约**不占**上游 `connection`（两侧可能同 ctx，见 `connection/contract.ts` 头注）。
    const host = ctx.get("zephyr-connection", false);
    const authorize = callableOf(host, "authorizeIndex");
    if (authorize === undefined) return;
    this.withAuthorize((req, res) => typeof authorize(req, res, false) === "boolean");
  }

  /** 装配方可注入页面认证（可选）。 */
  withAuthorize(authorize: (req: IncomingMessage, res: ServerResponse) => boolean): this {
    this.authorizeIndex = authorize;
    return this;
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // 桌面形态的请求可能带完整 URL（自定义协议）：先归一成路径。
    if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(req.url ?? "")) {
      const absolute = new URL(req.url ?? "");
      req.url = `${absolute.pathname}${absolute.search}`;
    }
    const path = (req.url ?? "/").split("?")[0] ?? "/";
    if (path.startsWith("/.well-known/")) {
      res.writeHead(204);
      res.end();
      return;
    }
    if (REPO_PATH.test(path)) {
      this.logger.warn(`[serve] reject repo path ${path} referer=${req.headers.referer ?? "-"}`);
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("这是仓库里的路径（打包形态下不存在）\n");
      return;
    }
    // `node_modules` 里的路径**一律归联邦链**：vite 只该服务仓库源码，三方包走按包预编译的产物。
    // 请求形如 `/@fs/<abs>/node_modules/<pkg>/<subpath>`（pnpm 是 `.../node_modules/.pnpm/<pkg>@<ver>/node_modules/<pkg>/...`）。
    const federated = await this.redirectNodeModules(path, res);
    if (federated) return;
    // 例外前缀**先判**：`/_zephyr`（联邦资产与 `@fs` / `@vite` / `@id` 的 vite URL 空间，入站由
    // `stripZephyrPrefix` 剥回 vite 自己的空间）与 `/api` 都交给资产，投不到就 404；它们不归页面兜底。
    if (isExceptionPath(path)) {
      if (await this.assets.serve(req, res)) return;
      this.notFound(res);
      return;
    }
    // 末段带 `.` 的看起来是文件：404（`/index.html` 是页面骨架自己，除外）。
    if (path !== "/index.html" && lastSegmentHasDot(path)) {
      this.notFound(res);
      return;
    }
    // 其余：GET / HEAD 回页面骨架（认证与 HMR 注入在 `replyPage` 里）；别的方法没有页面可回。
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
    res.end("client-modules: 前端资产没有这条路由\n");
  }

  /**
   * `/@fs/…/node_modules/<pkg>/…`（含 `/_zephyr/@fs/…` 的对外写法）→ 302 到联邦地址（解析不到就交给 vite）。
   *
   * **当文件名单里的包不 302**：dev 形态点名的包（`dev.include`，本部署是 `@morlay/*`）走 vite 逐文件，
   * 它的源码文件（`node_modules/<pkg>/src/…`）必须由 vite 自己服务。302 会把「`src/ui/index.ts` 这种实现
   * 文件路径」当出口名再造一份产物——同一个包于是有 `ui.js` 与 `src/ui/index.ts.js` 两套 chunk，各定义一遍
   * 同一个类（`RemoteGroupFaces` 成两个令牌，装配期报「没有提供者」）。
   * @param path - 请求路径（已去 query）。
   * @param res - 应答的对象。
   * @returns 是否已 302 应答。
   */
  private async redirectNodeModules(path: string, res: ServerResponse): Promise<boolean> {
    // 入站有两条写法：`/@fs/…`（strip 之后）与 `/_zephyr/@fs/…`（浏览器看到的对外形式）。
    const stripped = stripZephyrPrefix(path);
    if (!stripped.startsWith("/@fs/") || !stripped.includes("/node_modules/")) return false;
    const after = stripped.slice(stripped.lastIndexOf("/node_modules/") + "/node_modules/".length);
    const match = /^((?:@[^/]+\/)?[^/]+)\/(.+)$/u.exec(after);
    if (match === null) return false;
    const [, name, subpath] = match;
    if (name === undefined || subpath === undefined) return false;
    if (isDevFile(name, this.devFilePatterns())) return false;
    const url = await this.federation.depsUrl(`${name}/${subpath}`);
    if (url === undefined) return false;
    res.writeHead(302, { location: url, "cache-control": "no-store" });
    res.end();
    return true;
  }

  /** 当文件名单的 glob（每次读 `Federation.config`：装配面的配置是唯一真相）。 */
  private devFilePatterns(): RegExp[] {
    return this.federation.config.dev.include.map(globToRegExp);
  }

  private async replyPage(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (this.authorizeIndex !== undefined && !this.authorizeIndex(req, res)) return;
    const html = await readFile(join(this.bootDir, "index.html"), "utf8").catch(() => undefined);
    if (html === undefined) {
      this.logger.warn(`[serve] 页面骨架读不到：${join(this.bootDir, "index.html")}`);
      res.writeHead(404);
      res.end();
      return;
    }
    // 入口 script 换成**绝对**地址 `/_zephyr/@fs/<bootDir>/<entry>`：相对 `./app-boot.ts` 在深链页面上会
    // 被浏览器解析到 `/conversations/app-boot.ts`。入口按 HTML 里 `type="module"` 的相对 src 取，不看文件名。
    let injected = html.replace(
      LOCAL_ENTRY_SCRIPT,
      (_whole: string, head: string, src: string, tail: string) =>
        `${head}${ZEPHYR_PREFIX}/@fs${join(this.bootDir, src)}${tail}`,
    );
    if (this.assets.hmr) {
      injected = injected.replace(
        "</head>",
        `  <script type="module" src="${ZEPHYR_PREFIX}/@vite/client"></script>\n  </head>`,
      );
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
    res.end(req.method === "HEAD" ? undefined : injected);
  }
}
