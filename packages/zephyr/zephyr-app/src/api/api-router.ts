// api-group载体的契约：路由表 + 请求分派 + 每组 openapi 现算。
//
// 准入、`/api` 前缀与写回 node 响应归 `ConnectionDefault`（`src/connection.service.ts`）；
// 这里只管已注册的 api-group路由与 `openapi.json`——未命中的请求返回 `undefined` 交上游。
import { Injectable } from "@morlay/zephyr";
import type { ApiMiddleware } from "./middleware.ts";
import type { OpenApiDocument } from "./openapi.ts";

/** 一条已挂载路由的处理器：`request` 是原始请求，`params` 是从路径模板解出的变量。 */
export type RouteHandler = (
  request: Request,
  params: Readonly<Record<string, string>>,
) => Promise<Response>;

/** 一条已挂载的路由（`routes()` 的快照项）。 */
export interface AttachedRoute {
  readonly method: string;
  /** 完整路径（含 `/api` 前缀；模板变量写作 `{name}`）。 */
  readonly path: string;
  readonly handler: RouteHandler;
}

/**
 * api-group的路由表与分派契约。
 *
 * 一个实现拥有：已挂载契约的路由表、严格输入解析、middleware 顺序、统一错误体、响应编码（含 SSE）
 * 与 `GET /api/{group}/{version}/openapi.json` 现算。
 */
@Injectable()
export abstract class ApiRouter {
  /**
   * 挂载一个 `@ApiGroup` 契约（`provider` 是实现该契约的对象）。
   * @param contract - 带 `@ApiGroup` 的契约类。
   * @param provider - 契约方法所在的实现对象。
   * @param middleware - 组级 middleware 实例（按 `instanceof` 与声明里的令牌匹配）。
   * @returns 注销函数：摘掉这个契约挂上的全部路由（幂等）。
   */
  abstract attach(
    contract: Function,
    provider: object,
    middleware?: readonly ApiMiddleware[],
  ): () => void;

  /**
   * 分派一条请求：命中已挂载路由（或已注册组的 `openapi.json`）就给响应，否则 `undefined`。
   * @param request - 原始请求（URL 含 `/api` 前缀）。
   * @returns 命中时的响应，未命中时 `undefined`。
   */
  abstract handle(request: Request): Promise<Response | undefined>;

  /**
   * 一个已注册组的 OpenAPI 文档（按该组已挂载的契约现算）。
   * @param group - 组名。
   * @param version - 版本。
   * @returns 文档；该组没挂载任何契约时 `undefined`。
   */
  abstract openApiOf(group: string, version: string): OpenApiDocument | undefined;

  /** 当前已挂载路由的快照（按挂载顺序）。 */
  abstract routes(): readonly AttachedRoute[];
}
