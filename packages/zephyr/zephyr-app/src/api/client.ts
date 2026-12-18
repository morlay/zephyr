// 浏览器侧的 `apiClient`：按契约元数据拼 URL、按统一规则序列化参数、按 output 形态解码，非 2xx 抛 `ResponseError`。
//
// 纯函数：不建 Cordis 行、不引 node 模块——宿主与浏览器都只是 `fetch` 的调用方。
// 与载体共用同一份声明元数据（`apiContractOf`），不经 OpenAPI 生成。

import { isRecord } from "@morlay/zephyr-app/contract";
import { apiContractOf } from "./api-annotation.ts";
import { DEFAULT_API_BASE_PATH, endpointPathOf } from "./api-group.ts";
import type { ApiBodyMeta, ApiParamMeta, ApiRouteMeta } from "./api-meta.ts";
import { paramSerializationOf } from "./param.ts";
import { noContent, ok, stream, type ApiResult } from "./result.ts";
import { readSseFrames } from "./sse.ts";
import type { ErrorResponse, StatusErrorDescriptor } from "./status-error.ts";

/** 建一个客户端要的东西：服务根、基路径（缺省 `/api`）、fetch 与默认请求头。 */
export interface ApiClientOptions {
  /** 服务根（如 `http://127.0.0.1:7331`），不带 `/api`。 */
  readonly baseURL: string;
  /** 基路径，缺省 `/api`。 */
  readonly basePath?: string | undefined;
  /** 注入的 fetch（缺省 `globalThis.fetch`）。 */
  readonly fetch?: typeof globalThis.fetch | undefined;
  /** 每次请求都带上的默认请求头。 */
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

/** 一次调用的选项：取消信号与这次请求的额外请求头。 */
export interface ApiClientCallOptions {
  readonly signal?: AbortSignal | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

/** 契约类（构造面）的实例类型：调用面的键与签名从它的方法推出来。 */
type ContractInstance<C extends Function> = C extends abstract new (...args: never[]) => infer I
  ? I
  : never;

/** 方法的一参类型（契约方法的入参对象）。 */
type ClientParamsOf<F> = F extends (params: infer P, ...rest: never[]) => unknown ? P : never;

/** 方法的返回类型（契约方法返回 `Promise<ApiResult<X>>`，这里取 `ApiResult<X>`）。 */
type ClientResultOf<F> = F extends (params: never, ...rest: never[]) => Promise<infer R>
  ? R
  : never;

/** 契约实例上的函数键（被 `@ApiRoute` 装饰的方法）。 */
type ClientMethodKeys<C> = {
  [K in keyof C]-?: C[K] extends (...args: never[]) => unknown ? K : never;
}[keyof C];

/**
 * 由契约派生出来的调用面：`client[operationId](params, options?)`。
 *
 * 键是契约的方法名（= operationId），入参就是契约方法的第一参（`Param` 与 `body` 的键）。
 */
export type ApiClient<C> = {
  readonly [K in ClientMethodKeys<C>]: (
    params: ClientParamsOf<C[K]>,
    options?: ApiClientCallOptions,
  ) => Promise<ClientResultOf<C[K]>>;
};

/** 非 2xx 的响应：带状态码、响应头与解析后的统一错误体（形状对不上就是 `undefined`）。 */
export class ResponseError extends Error {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: ErrorResponse | undefined;

  constructor(
    status: number,
    statusText: string,
    headers: Readonly<Record<string, string>>,
    body: ErrorResponse | undefined,
  ) {
    super(body?.msg ?? statusText);
    this.name = "ResponseError";
    this.status = status;
    this.headers = headers;
    this.body = body;
  }

  /** 业务编码（= HTTP 状态码，与统一错误体的 `code` 同义）。 */
  get code(): number {
    return this.status;
  }

  /** 错误链（错误体里没有就是空数组）。 */
  get errors(): readonly StatusErrorDescriptor[] {
    return this.body?.errors ?? [];
  }
}

/** 运行期的一个发送函数（`params` 交给调用点契约类型检查，这里只认形状）。 */
type ClientMethod = (
  params: unknown,
  options?: ApiClientCallOptions,
) => Promise<ApiResult<unknown>>;

/**
 * 建一个浏览器侧的 api 客户端。
 * @param contract - 带 `@ApiGroup` 的契约类。
 * @param options - 服务根、基路径、fetch 与默认请求头。
 * @returns 按 operationId 索引的调用面（每个方法返回 `Promise<ApiResult<X>>`）。
 * @throws 契约没有 `@ApiGroup`、两个方法同名（同一 api-group 内 operationId 必须唯一）。
 */
export function apiClient<C extends Function>(
  contract: C,
  options: ApiClientOptions,
): ApiClient<ContractInstance<C>> {
  const meta = apiContractOf(contract);
  const basePath = options.basePath ?? DEFAULT_API_BASE_PATH;
  const baseURL = options.baseURL.replace(/\/$/u, "");
  const doFetch = options.fetch ?? globalThis.fetch;
  const defaults = options.headers ?? {};
  const methods: Record<string, ClientMethod> = {};
  for (const route of meta.routes) {
    if (methods[route.operationId] !== undefined) {
      throw new Error(
        'apiClient: operationId "' +
          route.operationId +
          '" 声明了两次（同一 api-group 内方法名必须唯一）',
      );
    }
    const endpoint = baseURL + endpointPathOf(basePath, meta.group, route.path);
    methods[route.operationId] = async (params, call) =>
      await send(route, params, endpoint, doFetch, defaults, call);
  }
  return clientOf<ContractInstance<C>>(methods);
}

/** 把运行期的「operationId → 发送函数」表交成契约派生出来的调用面。 */
function clientOf<C>(methods: Record<string, ClientMethod>): ApiClient<C> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 运行期只有这张表，而 ApiClient<C> 的键与方法签名是契约类型的投影：两边等价，但类型层面推不过去，这里是唯一的桥。
  return methods as unknown as ApiClient<C>;
}

/** 参数序列化往哪写（三个下沉口）。 */
interface ParamSink {
  path(name: string, text: string): void;
  query(name: string, text: string): void;
  header(name: string, text: string): void;
}

async function send(
  route: ApiRouteMeta,
  params: unknown,
  endpoint: string,
  doFetch: typeof globalThis.fetch,
  defaults: Readonly<Record<string, string>>,
  call: ApiClientCallOptions | undefined,
): Promise<ApiResult<unknown>> {
  const values = isRecord(params) ? params : {};
  const own = new Set(route.ownParamKeys);
  const headers = new Headers({ ...defaults, ...call?.headers });
  const queries: [string, string][] = [];
  const missing: string[] = [];
  let url = endpoint;

  const sink: ParamSink = {
    path: (name, text) => {
      url = url.replace("{" + name + "}", encodeURIComponent(text));
    },
    query: (name, text) => {
      queries.push([name, text]);
    },
    header: (name, text) => {
      headers.set(name, text);
    },
  };

  for (const param of route.params) {
    // 只发本 operation 自己声明的参数：middleware 的输入由载体那条链路解析，不是客户端给的。
    if (!own.has(param.key)) continue;
    const value = values[param.key];
    if (param.location === "cookie") {
      if (value === undefined) continue;
      throw new Error(
        '"' +
          route.operationId +
          '": 参数 "' +
          param.name +
          '" 在 cookie 位置；浏览器不能设置 Cookie 头',
      );
    }
    if (value === undefined) {
      if (param.location === "path") missing.push(param.name);
      continue;
    }
    writeParam(param, value, sink);
  }

  if (missing.length > 0) {
    throw new Error(
      '"' +
        route.operationId +
        '" 缺少必填的路径参数：' +
        missing.map((name) => '"' + name + '"').join("、") +
        "（Param.Path 的值填不进 URL 模板，请求会打到带占位符的地址上）",
    );
  }

  const init: RequestInit = { method: route.method, headers };
  if (call?.signal !== undefined) init.signal = call.signal;
  const request = route.request;
  if (request !== undefined) {
    const body = values["body"];
    if (body === undefined) {
      throw new Error(
        '"' + route.operationId + '" 需要请求体（input.body），但 params.body 是 undefined',
      );
    }
    if (!headers.has("content-type")) headers.set("content-type", request.contentType);
    init.body = encodeBody(request, body, route.operationId);
  }

  const search = new URLSearchParams();
  for (const [name, text] of queries) search.append(name, text);
  const query = search.toString();
  const response = await doFetch(url + (query === "" ? "" : "?" + query), init);
  const responseHeaders = Object.fromEntries(response.headers);

  if (!response.ok) {
    throw new ResponseError(
      response.status,
      response.statusText,
      responseHeaders,
      await errorResponseOf(response),
    );
  }
  return await resultOf(route, response, responseHeaders);
}

/** 一个参数值按共享的序列化规则写进下沉口。 */
function writeParam(param: ApiParamMeta, value: unknown, sink: ParamSink): void {
  const serialization = paramSerializationOf(param);
  if (param.location === "query") {
    writeQuery(param, value, sink);
    return;
  }
  const text = textOf(value, serialization.explode);
  if (param.location === "path") {
    sink.path(param.name, text);
    return;
  }
  sink.header(param.name, text);
}

/** query 的写法：数组重复 key（form + explode），对象 `name[k]=v`（deepObject），标量一个 key。 */
function writeQuery(param: ApiParamMeta, value: unknown, sink: ParamSink): void {
  if (Array.isArray(value)) {
    for (const item of value) sink.query(param.name, scalarText(item));
    return;
  }
  if (isRecord(value)) {
    for (const [key, entry] of Object.entries(value)) {
      sink.query(param.name + "[" + key + "]", scalarText(entry));
    }
    return;
  }
  sink.query(param.name, scalarText(value));
}

/** path / header / cookie 的写法（simple / form，explode = false）：数组与对象都用 `,` 串起来。 */
function textOf(value: unknown, explode: boolean): string {
  if (Array.isArray(value)) return value.map((item) => scalarText(item)).join(",");
  if (isRecord(value)) {
    const parts: string[] = [];
    for (const [key, entry] of Object.entries(value)) {
      if (explode) {
        parts.push(key + "=" + scalarText(entry));
        continue;
      }
      parts.push(key, scalarText(entry));
    }
    return parts.join(",");
  }
  return scalarText(value);
}

function scalarText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === null || value === undefined) return "";
  return JSON.stringify(value) ?? "";
}

/** 请求体按声明形态编码（json → JSON 文本，text → 文本，bytes → Uint8Array 原样）。 */
function encodeBody(meta: ApiBodyMeta, body: unknown, operationId: string): BodyInit {
  if (meta.kind === "json") return JSON.stringify(body);
  if (meta.kind === "text") return String(body);
  // 拷一份 `Uint8Array<ArrayBuffer>`：`BodyInit` 只收非共享底层的 buffer，直接传共享底层的那份会被类型门拦下。
  if (body instanceof Uint8Array) return new Uint8Array(body);
  throw new TypeError('"' + operationId + '": bytes 请求体必须是 Uint8Array');
}

/** 响应按 output 形态解码成 `ApiResult`（SSE 的 `body` 是帧迭代器）。 */
async function resultOf(
  route: ApiRouteMeta,
  response: Response,
  headers: Readonly<Record<string, string>>,
): Promise<ApiResult<unknown>> {
  const meta = route.response;
  const options = { status: response.status, headers };
  switch (meta.kind) {
    case "empty":
      return noContent(options);
    case "text":
      return ok(await response.text(), options);
    case "bytes":
      return ok(new Uint8Array(await response.arrayBuffer()), options);
    case "sse": {
      const body = response.body;
      if (body === null) {
        throw new Error('"' + route.operationId + '" 的 output 是 Content.Sse，但响应没有体');
      }
      return stream(readSseFrames<unknown>(body), options);
    }
    case "json": {
      const parsed: unknown = await response.json();
      return ok(parsed, options);
    }
    default:
      throw new Error('"' + route.operationId + '": 认不出的响应形态 ' + String(meta.kind));
  }
}

/** 非 2xx 的响应体：形状对得上统一错误体就收下，否则 `undefined`（消息退回 statusText）。 */
async function errorResponseOf(response: Response): Promise<ErrorResponse | undefined> {
  const payload: unknown = await response.json().catch(() => undefined);
  return isErrorResponse(payload) ? payload : undefined;
}

/** `{ code, msg, errors }` 形状判据（统一错误体，见 `status-error.ts`）。 */
function isErrorResponse(value: unknown): value is ErrorResponse {
  if (!isRecord(value)) return false;
  const code = value["code"];
  const msg = value["msg"];
  const errors = value["errors"];
  return typeof code === "number" && typeof msg === "string" && Array.isArray(errors);
}
