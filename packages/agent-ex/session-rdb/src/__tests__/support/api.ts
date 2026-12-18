// REST 面的测试调用口：把请求交给装配里的 `ApiRouter`（`/api` 前缀那条载体），按响应读状态码与体。
//
// 为什么走载体而不是直调实现实例：判据是 **wire 面**（路径 / 方法 / 严格解析 / 状态码 / 统一错误体 /
// 响应 schema 校验）——直调实现把这些一层都跳过，等于不判。
import type { TokenClass } from "@morlay/zephyr";
import { ApiRouter } from "@morlay/zephyr-app/api";

/** 本组在真实 HTTP 上的基路径（`@ApiGroup("better-session", "v1")`）。 */
export const API_BASE = "/api/better-session/v1";

/** 客户端侧 `ClientConnection` 的替身主页（`apiClient` 的 baseURL 取自它）。 */
export const TEST_HOST_HOME = "http://better-session.test";

/** `ClientConnection` 的最小替身：`apiClient` 只读 `generation.getSnapshot().host.home`。 */
export const clientConnectionStub = {
  generation: {
    getSnapshot: () => ({ id: 1, host: { home: TEST_HOST_HOME } }),
    subscribe: () => () => {},
  },
};

/** 一次调用的描述：方法、组内路径（已含 `/api/better-session/v1`）、query 与 JSON 体。 */
export interface ApiCall {
  readonly method: string;
  readonly path: string;
  readonly query?: Readonly<
    Record<string, string | number | boolean | readonly string[] | undefined>
  >;
  readonly body?: unknown;
}

/** 装配面（按令牌取服务的那两格）：`App` 与本包测试的 `MountedRows` 都满足它。 */
export interface ServiceHost {
  get<T>(token: TokenClass<T>): T;
}

/** 装配里的 `ApiRouter`（`provideApiGroups()` 装的那一行）。 */
export function apiRouterOf(app: ServiceHost): ApiRouter {
  return app.get(ApiRouter);
}

/**
 * 按 `ApiCall` 造一条 `Request` 并交给载体分派。
 * @param app - 装配面（按令牌取 `ApiRouter`）。
 * @param call - 方法、路径、query 与体。
 * @returns 载体给的响应（没认领这条路由就抛：判据要的是「路由在」）。
 */
export async function apiCall(app: ServiceHost, call: ApiCall): Promise<Response> {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(call.query ?? {})) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) search.append(name, item);
      continue;
    }
    search.append(name, String(value));
  }
  const query = search.toString();
  const url = TEST_HOST_HOME + call.path + (query === "" ? "" : "?" + query);
  const init: RequestInit = { method: call.method };
  if (call.body !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(call.body);
  }
  const response = await apiRouterOf(app).handle(new Request(url, init));
  if (response === undefined) {
    throw new Error(`api-group 没有认领这条路由：${call.method} ${call.path}`);
  }
  return response;
}

/**
 * 读一次成功响应：状态码要对得上（缺省 200），体按 JSON 解析并按调用点声明的 `T` 看。
 * @param response - 载体给的响应。
 * @param expectedStatus - 期望的状态码。
 * @returns 解析后的响应体。
 */
export async function jsonOf<T = unknown>(response: Response, expectedStatus = 200): Promise<T> {
  const text = await response.text();
  if (response.status !== expectedStatus) {
    throw new Error(`期望 ${String(expectedStatus)}，拿到 ${String(response.status)}：${text}`);
  }
  const parsed: unknown = JSON.parse(text);
  if (!isValueOf<T>(parsed)) throw new TypeError("[api spec] 响应体解析不出值");
  return parsed;
}

/**
 * 判据：解析出来的值是调用点声明的 `T`（与 `valueOfWire` 同一条口径：运行期只判「解出来了」）。
 * @param value - `JSON.parse` 的结果。
 * @returns 能不能按 `T` 用。
 */
function isValueOf<T>(value: unknown): value is T {
  return value !== undefined;
}

/** 统一错误体的形状（`{ code, msg, errors[] }`）。 */
export interface WireFailure {
  readonly status: number;
  readonly code: string | undefined;
  readonly msg: string;
  readonly errors: readonly {
    readonly code: string;
    readonly message: string;
    readonly description?: string;
    readonly location?: string;
    readonly pointer?: string;
  }[];
}

/**
 * 读一次失败响应：状态码 >= 400，体是统一错误体；`code` 取错误链第一条的域码。
 * @param response - 载体给的响应。
 * @returns 状态码、域码与整份错误体。
 */
export async function failureOf(response: Response): Promise<WireFailure> {
  const text = await response.text();
  if (response.status < 400) {
    throw new Error(`期望一条失败响应，拿到 ${String(response.status)}：${text}`);
  }
  const parsed: unknown = JSON.parse(text);
  const body = isRecord(parsed) ? parsed : {};
  const errors = Array.isArray(body["errors"]) ? body["errors"] : [];
  const first: unknown = errors[0];
  const code = isRecord(first) && typeof first["code"] === "string" ? first["code"] : undefined;
  return {
    status: response.status,
    code,
    msg: typeof body["msg"] === "string" ? body["msg"] : "",
    // 错误链就是统一错误体的 `errors`：逐条按记录收窄，不声明一个形状再断言。
    errors: errors.filter(isFailureDescriptor),
  };
}

// 记到的一条错误描述符（缺必需两格就不算）。
function isFailureDescriptor(value: unknown): value is WireFailure["errors"][number] {
  return (
    isRecord(value) && typeof value["code"] === "string" && typeof value["message"] === "string"
  );
}

// 一条记录视图（数组不算：它没有字段可言）。
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 浏览器侧把 `fetch` 接到宿主那份 `ApiRouter` 上（同源相对 URL 的那条形态）。
 * @param host - 宿主装配面（按令牌取 `ApiRouter`）。
 * @returns 同形的 `fetch`。
 */
export function localApiFetchOf(host: ServiceHost): typeof globalThis.fetch {
  const router = apiRouterOf(host);
  return async (input, init) => {
    const url = requestUrlOf(input);
    const response = await router.handle(new Request(url, init));
    return response ?? new Response("not found", { status: 404 });
  };
}

/**
 * `fetch` 的第一参（`string | URL | Request`）→ URL（相对地址按测试主页解析）。
 * @param input - `fetch` 收到的第一参。
 * @returns 绝对地址。
 */
export function requestUrlOf(input: string | URL | Request): URL {
  if (typeof input === "string") return new URL(input, TEST_HOST_HOME);
  if (input instanceof URL) return input;
  return new URL(input.url);
}
