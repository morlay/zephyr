// 服务端 HTTP 宿主契约：令牌按服务语义命名（上游注册名 `webServer`）。
//
// **手写面**（上游 `@deepseek-ai/dsh-host-webserver` 的 `webServer` 服务的投影）。面本身在这里；
// 「上游有的一条不缺、一条不多」的判据在 `web-server.coverage.ts`——那个文件**不进发布面**：
// 那边靠声明合并取上游类型（`Context["webServer"]`），发布出去的 `.d.mts` 里消费方解析不到它，
// 而判据从来不是给消费方用的 API。
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import type { PeerScope } from "@deepseek-ai/dsh-client-connection";
import { Injectable } from "@morlay/zephyr";
import type { AssertCoveredStrict, AssertTrue } from "./coverage.ts";

/** 一条 HTTP 路由（`exact` 路径或 `prefix` 前缀）。 */
export interface WebRoute {
  readonly kind: "exact" | "prefix";
  readonly path: string;
  /**
   * 准入（上游 0.2.3）：`required` 表示这条路由要 owner Peer——派发前走 `Connection.admit`，
   * 被拒就回 rejection，通过就把这次请求代表的 peer 交给 handler。
   */
  readonly auth?: "required" | "none";
  handler(req: IncomingMessage, res: ServerResponse, peer?: PeerScope): void | Promise<void>;
}

/**
 * 一条 WebSocket 升级路由。
 *
 * 两条路由形状原本住 `src/web/route.types.ts`（"契约与实现共用"）：`WebServer` 搬进契约面后，
 * 契约面只许引契约面，所以它们跟着本体一起进来——实现侧（`web-server.service.ts`）反过来从
 * `@morlay/zephyr-app/contract` 取，方向是 `root → contract`。
 */
export interface WebUpgradeRoute {
  readonly path: string;
  handler(req: IncomingMessage, socket: Duplex, head: Buffer): void | Promise<void>;
}

/** 本契约的面：逐条与上游同名成员对齐，窄的两处（`port` / `register`）见各自注释，缺口见 coverage 文件。 */
interface WebServerFace {
  readonly host: string;
  /** 监听端口。本实现**恒为数字**（listen 之前是 `0`），比上游的 `number | undefined` 窄。 */
  readonly port: number;
  readonly protocol: "http:" | "https:";
  /** 底层 http server（`listen`/`close`/`on("upgrade")` 可用；不限定实现）。 */
  readonly server: HttpHost | undefined;
  /** 本地客户端访问本监听器的根 URL（上游 `getOrigin`，例如 `http://127.0.0.1:3080`）。 */
  readonly getOrigin: () => string;
  /** 注册一条 HTTP 路由（`auth: "required"` 的路由由本服务做准入并把 peer 交给 handler）。 */
  readonly register: (route: WebRoute) => () => void;
  readonly registerUpgrade: (route: WebUpgradeRoute) => () => void;
  readonly registerFallback: (
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
  ) => () => void;
  /** 注册一条 index.html 的原文改写（`applyIndexTaps` 按注册顺序跑）。 */
  readonly tapIndex: (transform: (html: string) => string) => () => void;
  /** 按注册顺序跑已注册的 index 改写（上游由 index 的渲染方在每次响应时调）。 */
  readonly applyIndexTaps: (html: string) => string;
  /** 已注册的路由快照（方法而不是属性：abstract 属性在运行时没有原型痕迹，面代理取不到）。 */
  readonly routesOf: () => readonly RegisteredRoute[];
}

/** 底层 http server 的最小面（node `http.Server` 与 `@hono/node-server` 的返回值都满足）。 */
export interface HttpHost {
  on(
    event: "upgrade",
    listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void,
  ): unknown;
  close(callback?: () => void): unknown;
  address(): { port: number } | string | null;
  listen(port: number, host: string, callback?: () => void): unknown;
}

/** 已注册路由的一条记录。`kind` 对 fallback 是 `"fallback"`。 */
export interface RegisteredRoute {
  readonly kind: "prefix" | "exact" | "fallback" | "upgrade";
  readonly path: string;
}

// 上游按驼峰名 `webServer` 读它（`connection` 的信任围栏、bundle 的装配行）：派生名 `web-server` 之外
// 再发布一份别名——与 `SessionPersistence` / `Setting` 同一口径。
@Injectable({ name: "webServer" })
export abstract class WebServer {
  abstract readonly host: WebServerFace["host"];

  abstract readonly port: WebServerFace["port"];

  abstract readonly protocol: WebServerFace["protocol"];

  abstract readonly server: WebServerFace["server"];

  abstract getOrigin(): string;

  abstract register(route: WebRoute): () => void;

  abstract registerUpgrade(route: WebUpgradeRoute): () => void;

  abstract registerFallback(
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
  ): () => void;

  abstract tapIndex(transform: (html: string) => string): () => void;

  abstract applyIndexTaps(html: string): string;

  abstract routesOf(): readonly RegisteredRoute[];
}

/**
 * 与本地面 {@link WebServerFace} 的双向对齐：**不用 `implements`**（`src/contract/` 面里它被
 * `zephyr-faces/no-implements-upstream` 禁：单向关系看不见多出来的一行）。上游那边的双向判据仍住
 * `src/web/web-server.coverage.ts`（它不随这一份进契约面：判据不是消费方的 API）。
 */
export type WebServerFaceCovered = AssertTrue<AssertCoveredStrict<WebServerFace, WebServer>>;

