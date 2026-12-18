// body 的五种形态：`Content.Json` / `Content.Text` / `Content.Bytes` / `Content.Sse` / `Content.Empty`；
// 响应头声明是 `HeaderDecl`（与参数、body 都不同）。

import { z } from "zod";
import type { ApiBodyKind, ApiBodyMeta, ApiHeaderMeta } from "./api-meta.ts";

/** body 的选项。 */
export interface ContentOptions {
  readonly description?: string | undefined;
  /** 覆盖默认的 content-type（仍只有一个）。 */
  readonly contentType?: string | undefined;
  /** 仅 output 有意义：成功响应的状态码（json/text/bytes 缺省 200，empty 缺省 204）。 */
  readonly status?: number | undefined;
}

/** 第二参可以简写成描述字符串。 */
export type ContentOptionsInput = ContentOptions | string;

function optionsOf(input: ContentOptionsInput | undefined): ContentOptions {
  if (input === undefined) return {};
  return typeof input === "string" ? { description: input } : input;
}

/** 一个 body 声明。 */
export interface BodyDecl<
  K extends ApiBodyKind = ApiBodyKind,
  S extends z.ZodType | undefined = z.ZodType | undefined,
> {
  readonly kind: K;
  readonly contentType: string;
  readonly schema: S;
  readonly description?: string | undefined;
  readonly status?: number | undefined;
}

/** 完整形态的 output：带状态码与响应头。 */
export interface OutputFull<S extends z.ZodType | undefined = z.ZodType | undefined> {
  readonly content: BodyDecl<ApiBodyKind, S>;
  readonly status?: number | undefined;
  readonly headers?: Readonly<Record<string, ApiHeaderMeta>> | undefined;
}

/** 成功响应的声明（`output`）。 */
export type OutputDecl = BodyDecl | OutputFull;

/** `output` 是不是完整形态。 */
export function isOutputFull(output: OutputDecl): output is OutputFull {
  return "content" in output;
}

/**
 * 响应头声明。
 * @param schema - 头值的 schema。
 * @param options - 描述与弃用标记。
 * @returns 响应头元数据。
 */
export function HeaderDecl(
  schema: z.ZodType,
  options: {
    readonly description?: string | undefined;
    readonly deprecated?: boolean | undefined;
  } = {},
): ApiHeaderMeta {
  return {
    schema,
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(options.deprecated === undefined ? {} : { deprecated: options.deprecated }),
  };
}

const bytesSchema = z.custom<Uint8Array>((value) => value instanceof Uint8Array, {
  error: "必须是 Uint8Array",
});

/** body 工厂：五种形态。 */
export const Content = {
  /** `application/json`（schema 必填）。 */
  Json: <S extends z.ZodType>(schema: S, options?: ContentOptionsInput): BodyDecl<"json", S> => {
    const resolved = optionsOf(options);
    return bodyDecl("json", resolved.contentType ?? "application/json", schema, resolved);
  },
  /** `text/plain`。 */
  Text: (options?: ContentOptionsInput): BodyDecl<"text", z.ZodString> => {
    const resolved = optionsOf(options);
    return bodyDecl("text", resolved.contentType ?? "text/plain", z.string(), resolved);
  },
  /** 任意二进制（`Uint8Array`）。 */
  Bytes: (
    contentType: string,
    options?: ContentOptionsInput,
  ): BodyDecl<"bytes", typeof bytesSchema> => {
    const resolved = optionsOf(options);
    return bodyDecl("bytes", resolved.contentType ?? contentType, bytesSchema, resolved);
  },
  /** `text/event-stream`：帧类型 ⇔ 方法返回 `ApiResult<AsyncIterable<帧>>`。 */
  Sse: <S extends z.ZodType>(frame: S, options?: ContentOptionsInput): BodyDecl<"sse", S> => {
    const resolved = optionsOf(options);
    return bodyDecl("sse", resolved.contentType ?? "text/event-stream", frame, resolved);
  },
  /** 无体（缺省 204）。 */
  Empty: (options?: ContentOptionsInput): BodyDecl<"empty", undefined> => {
    const resolved = optionsOf(options);
    return bodyDecl("empty", resolved.contentType ?? "", undefined, resolved);
  },
};

function bodyDecl<K extends ApiBodyKind, S extends z.ZodType | undefined>(
  kind: K,
  contentType: string,
  schema: S,
  options: ContentOptions,
): BodyDecl<K, S> {
  return {
    kind,
    contentType,
    schema,
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(options.status === undefined ? {} : { status: options.status }),
  };
}

/**
 * 一个 body 声明 → 元数据。
 * @param decl - body 声明。
 * @param role - 请求还是响应（决定默认状态码与错误文案）。
 * @returns body 元数据。
 */
export function bodyMetaOf(decl: BodyDecl, role: "request" | "response"): ApiBodyMeta {
  return {
    kind: decl.kind,
    contentType: decl.contentType,
    ...(decl.schema === undefined ? {} : { schema: decl.schema }),
    ...(decl.status === undefined ? {} : { status: decl.status }),
    ...(decl.description === undefined ? {} : { description: decl.description }),
    ...(role === "response" ? {} : {}),
  };
}

/**
 * 一份 `output` 声明 → 元数据（合并完整形态的状态码与响应头）。
 * @param output - `output` 声明。
 * @returns 响应体元数据。
 */
export function outputMetaOf(output: OutputDecl): ApiBodyMeta {
  if (!isOutputFull(output)) return bodyMetaOf(output, "response");
  const meta = bodyMetaOf(output.content, "response");
  const status = output.status ?? meta.status;
  return {
    ...meta,
    ...(status === undefined ? {} : { status }),
    ...(output.headers === undefined ? {} : { headers: output.headers }),
  };
}

/**
 * 成功响应的状态码（缺省：empty 204，其余 200）。
 * @param response - 响应体元数据。
 * @returns 状态码。
 */
export function responseStatusOf(response: ApiBodyMeta): number {
  if (response.status !== undefined) return response.status;
  return response.kind === "empty" ? 204 : 200;
}
