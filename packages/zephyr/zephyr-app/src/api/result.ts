// 契约方法的返回值：一律包成 `ApiResult`（body 之外带 status / headers），SSE 与无体也一样。

/** 一次响应的包：body、状态码与响应头。 */
export interface ApiResult<B> {
  readonly body: B;
  readonly status?: number | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

/** 包裹的形态：普通值 / 流 / 无体。 */
export type ApiResultKind = "value" | "stream" | "empty";

/** 包裹的选项。 */
export interface ApiResultOptions {
  readonly status?: number | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

const kinds = new WeakMap<object, ApiResultKind>();

function resultOf<B>(body: B, kind: ApiResultKind, options: ApiResultOptions): ApiResult<B> {
  const result: ApiResult<B> = {
    body,
    ...(options.status === undefined ? {} : { status: options.status }),
    ...(options.headers === undefined ? {} : { headers: options.headers }),
  };
  kinds.set(result, kind);
  return result;
}

/**
 * 普通值响应。
 * @param body - 响应体（按 output 形态编码）。
 * @param options - 状态码与响应头。
 * @returns 包裹。
 */
export function ok<B>(body: B, options: ApiResultOptions = {}): ApiResult<B> {
  return resultOf(body, "value", options);
}

/**
 * 流式响应（`Content.Sse`）。
 * @param frames - 逐帧产出的迭代器。
 * @param options - 状态码与响应头。
 * @returns 包裹。
 */
export function stream<F>(
  frames: AsyncIterable<F>,
  options: ApiResultOptions = {},
): ApiResult<AsyncIterable<F>> {
  return resultOf(frames, "stream", options);
}

/**
 * 无体响应（`Content.Empty`，缺省 204）。
 * @param options - 状态码与响应头。
 * @returns 包裹。
 */
export function noContent(options: ApiResultOptions = {}): ApiResult<void> {
  return resultOf(undefined, "empty", options);
}

/**
 * 一个返回值是哪个工厂的产物（不是三者的产物就是 `undefined`）。
 * @param value - 处理器返回值。
 * @returns 形态。
 */
export function resultKindOf(value: unknown): ApiResultKind | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  return kinds.get(value);
}
