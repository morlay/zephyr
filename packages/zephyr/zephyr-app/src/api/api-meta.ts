// api 契约的元数据：声明层产出，载体 / openapi 导出 / 浏览器 client 都只读它。

import type { z } from "zod";
import type { ApiGroupRef } from "./api-group.ts";
import type { StatusErrorClass } from "./status-error.ts";

/** 契约里任何 schema 的宽面类型（zod）。 */
export type ApiSchema = z.ZodType;

/** HTTP 方法（OpenAPI PathItem 的键，大写）。 */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

/** 参数位置（与 OpenAPI 的 `in` 同词，单数）。 */
export type ParamLocation = "path" | "query" | "header" | "cookie";

/** 错误详情的位置：四种参数位置加 `body`。 */
export type ErrorLocation = ParamLocation | "body";

/** 响应体的形态（五种）。 */
export type ApiBodyKind = "json" | "text" | "bytes" | "sse" | "empty";

/** OpenAPI `externalDocs`。 */
export interface ApiExternalDocs {
  readonly url: string;
  readonly description?: string | undefined;
}

/** OpenAPI `security`（每条是一个 scheme 名到 scopes 的表）。 */
export type ApiSecurity = readonly Readonly<Record<string, readonly string[]>>[];

/** OpenAPI `info`。 */
export interface ApiInfo {
  readonly title: string;
  readonly version?: string | undefined;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly termsOfService?: string | undefined;
  readonly contact?: Readonly<Record<string, string>> | undefined;
  readonly license?: Readonly<Record<string, string>> | undefined;
}

/** OpenAPI `tags` 的一项。 */
export interface ApiTag {
  readonly name: string;
  readonly description?: string | undefined;
  readonly externalDocs?: ApiExternalDocs | undefined;
}

/** OpenAPI `servers` 的一项。 */
export interface ApiServer {
  readonly url: string;
  readonly description?: string | undefined;
}

/** 响应头声明（`output.headers`）。 */
export interface ApiHeaderMeta {
  readonly schema: ApiSchema;
  readonly description?: string | undefined;
  readonly deprecated?: boolean | undefined;
}

/** 一个请求参数（path / query / header / cookie）的元数据。 */
export interface ApiParamMeta {
  /** TS 侧字段名。 */
  readonly key: string;
  /** 线上名（缺省 = key）。 */
  readonly name: string;
  readonly location: ParamLocation;
  readonly schema: ApiSchema;
  readonly required: boolean;
  readonly description?: string | undefined;
  readonly deprecated?: boolean | undefined;
}

/** 一个 body 的元数据（请求体或响应体）。 */
export interface ApiBodyMeta {
  readonly kind: ApiBodyKind;
  readonly contentType: string;
  readonly schema?: ApiSchema | undefined;
  readonly status?: number | undefined;
  readonly description?: string | undefined;
  readonly headers?: Readonly<Record<string, ApiHeaderMeta>> | undefined;
}

/** 一个 callback 的声明（挂在一个 operation 上）。 */
export interface ApiCallbackMeta {
  readonly name: string;
  /** 目标 URL：OpenAPI runtime expression（如 `{$request.body#/callbackUrl}`）或字面量。 */
  readonly expression: string;
  readonly method: HttpMethod;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly request?: ApiBodyMeta | undefined;
  readonly response: ApiBodyMeta;
  readonly errors: readonly StatusErrorClass[];
}

/** 一个 webhook 的声明（挂在 api-group上）。 */
export interface ApiWebhookMeta {
  readonly name: string;
  readonly method: HttpMethod;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly request?: ApiBodyMeta | undefined;
  readonly response: ApiBodyMeta;
  readonly errors: readonly StatusErrorClass[];
}

/** 一个 operation 的元数据。 */
export interface ApiRouteMeta {
  /** = 契约方法名（同组内唯一）。 */
  readonly operationId: string;
  readonly method: HttpMethod;
  /** 组内相对路径（以 `/` 开头，可含 `{name}` 模板变量）。 */
  readonly path: string;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly tags?: readonly string[] | undefined;
  readonly deprecated?: boolean | undefined;
  readonly security?: ApiSecurity | undefined;
  readonly externalDocs?: ApiExternalDocs | undefined;
  /** 全部参数：middleware 的先、operation 自己的后。 */
  readonly params: readonly ApiParamMeta[];
  /** 本 operation 自己声明的参数键（方法签名校验与 handler 入参用它）。 */
  readonly ownParamKeys: readonly string[];
  readonly request?: ApiBodyMeta | undefined;
  readonly response: ApiBodyMeta;
  readonly errors: readonly StatusErrorClass[];
  /** middleware 令牌，按声明顺序。 */
  readonly middleware: readonly Function[];
  readonly callbacks: readonly ApiCallbackMeta[];
}

/** 一个 api-group的元数据（一个 `@ApiGroup` 装饰的契约类产出一份）。 */
export interface ApiGroupMeta {
  readonly group: ApiGroupRef;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly info?: ApiInfo | undefined;
  readonly tags?: readonly ApiTag[] | undefined;
  readonly servers?: readonly ApiServer[] | undefined;
  readonly security?: ApiSecurity | undefined;
  readonly middleware: readonly Function[];
  readonly routes: readonly ApiRouteMeta[];
  readonly webhooks: readonly ApiWebhookMeta[];
}

/** `@ApiMiddleware` 的声明面（装配期静态可读，不必实例化）。 */
export interface ApiMiddlewareMeta {
  readonly input: readonly ApiParamMeta[];
  readonly errors: readonly StatusErrorClass[];
}
