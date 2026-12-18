// 组级 middleware：只吃 raw `Request`；自身的输入与失败结果用 `@ApiMiddleware` 声明，并进组内每个 operation。

import type { ApiMiddlewareMeta } from "./api-meta.ts";
import { paramMetaOf, type ParamDecl } from "./param.ts";
import { assertStatusErrorClasses, type StatusErrorClass } from "./status-error.ts";

/** middleware 的实现面（放行返回 `undefined`，短路返回一个 `Response`）。 */
export interface ApiMiddleware {
  handle(request: Request): Promise<Response | undefined>;
}

/** `@ApiMiddleware` 的选项。 */
export interface ApiMiddlewareOptions {
  readonly input?: Readonly<Record<string, ParamDecl>> | undefined;
  readonly errors?: readonly StatusErrorClass[] | undefined;
}

const kMiddleware = Symbol("zephyr.api.middleware");

/**
 * 声明 class 是一个 api middleware 的令牌（`input` 进文档与解析，`errors` 进响应面）。
 * @param options - 声明面。
 * @returns 类装饰器。
 */
export function ApiMiddleware(options: ApiMiddlewareOptions = {}): ClassDecorator {
  return (target) => {
    const input = Object.entries(options.input ?? {}).map(([key, decl]) => paramMetaOf(key, decl));
    const errors = options.errors ?? [];
    Object.defineProperty(target, kMiddleware, {
      value: { input, errors } satisfies ApiMiddlewareMeta,
      configurable: true,
    });
  };
}

/**
 * 一个 middleware 令牌的声明面。
 * @param token - 被 `@ApiMiddleware` 装饰的类。
 * @param label - 报错前缀。
 * @returns 声明面（input 与 errors）。
 * @throws 令牌没写 `@ApiMiddleware`，或 errors 不合法。
 */
export function apiMiddlewareOf(token: Function, label: string): ApiMiddlewareMeta {
  const meta: unknown = Reflect.get(token, kMiddleware);
  if (!isMiddlewareMeta(meta)) {
    throw new Error(label + ": middleware " + nameOf(token) + " 没有 @ApiMiddleware 声明");
  }
  assertStatusErrorClasses(meta.errors, label);
  return meta;
}

function nameOf(token: Function): string {
  return typeof token.name === "string" ? token.name : "<anonymous>";
}

function isMiddlewareMeta(value: unknown): value is ApiMiddlewareMeta {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray(Reflect.get(value, "input")) &&
    Array.isArray(Reflect.get(value, "errors"))
  );
}
