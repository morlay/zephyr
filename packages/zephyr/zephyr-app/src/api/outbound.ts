// 出站发送器：callbacks 与 webhooks 共用一次 fetch、请求体与响应都按 schema 校验。
//
// 区别只在目标地址怎么来：callbacks 由载体按 expression 从这次请求解析；webhooks 由调用方给 targetUrl。

import { apiContractOf } from "./api-annotation.ts";
import type { ApiBodyMeta, ApiCallbackMeta, ApiWebhookMeta, HttpMethod } from "./api-meta.ts";
import { StatusError } from "./status-error.ts";

/** 一次出站调用的选项。 */
export interface OutboundCallOptions {
  readonly signal?: AbortSignal | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

/** 一次出站调用的结果。 */
export interface OutboundResult {
  readonly status: number;
  readonly headers: Headers;
  readonly body: unknown;
}

/** 这次请求里出站目标需要的上下文（已解析的输入 + 原始请求面）。 */
export interface CallbackRequestContext {
  readonly url: URL;
  readonly headers: Headers;
  readonly body: unknown;
  readonly pathParams: Readonly<Record<string, string>>;
}

/** 回调目标解析不出（expression 取不到值 / 不是 URL）。 */
export class CallbackTargetError extends StatusError {
  override get status(): number {
    return 500;
  }
  override get code(): string {
    return "CALLBACK_TARGET";
  }
  override get description(): string {
    return "回调目标无法解析";
  }
}

/** 出站调用失败（网络错误或非 2xx）。 */
export class OutboundFailed extends StatusError {
  override get status(): number {
    return 502;
  }
  override get code(): string {
    return "OUTBOUND_FAILED";
  }
  override get description(): string {
    return "出站调用失败";
  }
}

/**
 * 按 OpenAPI runtime expression 解出回调目标 URL。
 *
 * 支持：`{$request.body#/a/b}`、`{$request.query.<name>}`、`{$request.path.<name>}`、
 * `{$request.header.<name>}`，以及字面量 URL（绝对地址，或以 `/` 开头的同源路径）。
 * @param expression - 声明里的 expression。
 * @param context - 这次请求的上下文。
 * @returns 目标 URL。
 * @throws 解析不出目标（`CallbackTargetError`）。
 */
export function resolveCallbackTarget(expression: string, context: CallbackRequestContext): string {
  const trimmed = expression.trim();
  const runtime = /^\{([\s\S]+)\}$/u.exec(trimmed);
  if (runtime === null) return literalTarget(trimmed, context.url);
  const inner = (runtime[1] ?? "").trim();
  const value = runtimeValue(inner, context);
  if (value === undefined) {
    throw new CallbackTargetError("callback 的 expression 取不到目标：" + trimmed);
  }
  return literalTarget(value, context.url);
}

function literalTarget(value: string, base: URL): string {
  const trimmed = value.trim();
  if (trimmed === "") throw new CallbackTargetError("callback 目标为空");
  try {
    return new URL(trimmed).toString();
  } catch {
    // 不是绝对地址：以 `/` 开头的同源路径按当前请求的 origin 补齐。
  }
  if (trimmed.startsWith("/")) return new URL(trimmed, base.origin).toString();
  throw new CallbackTargetError("callback 目标不是 URL：" + trimmed);
}

function runtimeValue(expression: string, context: CallbackRequestContext): string | undefined {
  const bodyAt = expression.indexOf("$request.body#/");
  if (bodyAt === 0) {
    const pointer = expression.slice("$request.body#".length);
    const found = jsonPointerOf(context.body, pointer);
    if (typeof found === "string") return found;
    if (typeof found === "number" || typeof found === "boolean") return String(found);
    return undefined;
  }
  const named = /^\$request\.(query|path|header)\.(.+)$/u.exec(expression);
  if (named === null) return undefined;
  const where = named[1];
  const name = named[2] ?? "";
  if (where === "query") return context.url.searchParams.get(name) ?? undefined;
  if (where === "path") return context.pathParams[name];
  return context.headers.get(name) ?? undefined;
}

function jsonPointerOf(value: unknown, pointer: string): unknown {
  let current: unknown = value;
  for (const raw of pointer.split("/")) {
    const segment = raw.replace(/~1/gu, "/").replace(/~0/gu, "~");
    if (segment === "") continue;
    if (Array.isArray(current)) {
      if (!/^\d+$/u.test(segment)) return undefined;
      current = current[Number(segment)];
      continue;
    }
    if (typeof current !== "object" || current === null) return undefined;
    current = Reflect.get(current, segment);
  }
  return current;
}

/**
 * 发送一次出站调用（请求体按 input schema 校验，响应按 output schema 校验）。
 * @param target - 目标 URL。
 * @param method - HTTP 方法。
 * @param request - 出站请求体元数据（没有就是无体）。
 * @param response - 期望响应的元数据。
 * @param body - 出站请求体。
 * @param options - 取消信号与额外请求头。
 * @returns 结果（2xx 或声明内的状态码）。
 * @throws 请求体不合 schema（声明 bug）、网络错误或非 2xx（`OutboundFailed`）。
 */
export async function sendOutbound(
  target: string,
  method: HttpMethod,
  request: ApiBodyMeta | undefined,
  response: ApiBodyMeta,
  body: unknown,
  options: OutboundCallOptions = {},
): Promise<OutboundResult> {
  const headers = new Headers(options.headers);
  let payload: BodyInit | undefined;
  if (request !== undefined) {
    validateOutboundBody(request, body);
    if (request.kind === "json") {
      payload = JSON.stringify(body ?? null);
      if (!headers.has("content-type")) headers.set("content-type", request.contentType);
    } else if (request.kind === "text") {
      payload = textPayloadOf(body);
      if (!headers.has("content-type")) headers.set("content-type", request.contentType);
    } else if (request.kind === "bytes") {
      payload = body instanceof Uint8Array ? new Uint8Array(body) : new Uint8Array();
      if (!headers.has("content-type")) headers.set("content-type", request.contentType);
    }
  }
  let res: Response;
  try {
    res = await fetch(target, {
      method,
      headers,
      ...(payload === undefined ? {} : { body: payload }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
  } catch (error) {
    throw new OutboundFailed(
      "出站调用失败：" + (error instanceof Error ? error.message : String(error)),
    );
  }
  if (!res.ok) {
    throw new OutboundFailed("出站调用返回 " + String(res.status) + "：" + target);
  }
  const decoded = await decodeOutboundBody(response, res);
  return { status: res.status, headers: res.headers, body: decoded };
}

function validateOutboundBody(meta: ApiBodyMeta, body: unknown): void {
  const schema = meta.schema;
  if (schema === undefined) return;
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new Error("出站请求体不符合声明：" + JSON.stringify(parsed.error.issues));
  }
}

/** 文本出站请求体的字符串化：字符串原样，缺值空串，其余 JSON 形态。 */
function textPayloadOf(body: unknown): string {
  if (typeof body === "string") return body;
  if (body === undefined || body === null) return "";
  return JSON.stringify(body) ?? "";
}

async function decodeOutboundBody(meta: ApiBodyMeta, res: Response): Promise<unknown> {
  if (meta.kind === "empty") return undefined;
  if (meta.kind === "text") return res.text();
  if (meta.kind === "bytes") return new Uint8Array(await res.arrayBuffer());
  if (meta.kind === "sse") return undefined;
  const text = await res.text();
  if (text.trim() === "") return undefined;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new OutboundFailed("出站调用返回的不是 JSON：" + JSON.stringify(text.slice(0, 120)));
  }
  const schema = meta.schema;
  if (schema !== undefined) {
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new OutboundFailed("出站调用返回不符合声明：" + JSON.stringify(parsed.error.issues));
    }
  }
  return json;
}

/**
 * 一个 operation 的 callbacks 发送器表（handler 的第二参数）。
 * @param callbacks - 声明的 callbacks。
 * @param context - 这次请求的上下文（expression 从这里解析）。
 * @returns 名字 → 发送器。
 */
export function callbacksOf(
  callbacks: readonly ApiCallbackMeta[],
  context: CallbackRequestContext,
): Readonly<Record<string, (body: unknown, options?: OutboundCallOptions) => Promise<unknown>>> {
  const senders: Record<
    string,
    (body: unknown, options?: OutboundCallOptions) => Promise<unknown>
  > = {};
  for (const callback of callbacks) {
    senders[callback.name] = async (body: unknown, options?: OutboundCallOptions) => {
      const target = resolveCallbackTarget(callback.expression, context);
      return await sendOutbound(
        target,
        callback.method,
        callback.request,
        callback.response,
        body,
        options,
      );
    };
  }
  return senders;
}

/** webhooks 的发送器。 */
export type ApiWebhookSender = (
  targetUrl: string,
  body: unknown,
  options?: OutboundCallOptions,
) => Promise<OutboundResult>;

/**
 * 一个 api-group的 webhooks 发送器（目标 URL 由调用方给）。
 * @param contract - 带 `@ApiGroup` 的契约类。
 * @returns webhook 名 → 发送器。
 */
export function apiWebhooks(contract: Function): Readonly<Record<string, ApiWebhookSender>> {
  const meta = apiContractOf(contract);
  const senders: Record<string, ApiWebhookSender> = {};
  for (const webhook of meta.webhooks) {
    senders[webhook.name] = async (
      targetUrl: string,
      body: unknown,
      options?: OutboundCallOptions,
    ) =>
      await sendOutbound(
        targetUrl,
        webhook.method,
        webhook.request,
        webhook.response,
        body,
        options,
      );
  }
  return senders;
}

export type { ApiWebhookMeta };
