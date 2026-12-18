// OpenAPI 3.1 导出：契约元数据 → 一份文档（纯函数：只读声明面，不碰运行时、不发请求）。
//
// 两件事在这里收口：
// 1. 路径与 operation 的拼装：`paths` 的键带 `/api/{group}/{version}` 前缀，callbacks 挂到 operation 上，
//    webhooks 挂到文档根；
// 2. zod → JSON Schema：`z.toJSONSchema`（Draft 2020-12）把命名 schema 放进 `$defs` 并以 `#/$defs/X` 引用，
//    这里把定义提升到 `components.schemas` 并把引用改写成 `#/components/schemas/X`——
//    判据是「文档里每个 `$ref` 都能从根解析」。

import { isRecord, messageOf, recordOf } from "@morlay/zephyr-app/contract";
import { z } from "zod";
import { apiContractOf } from "./api-annotation.ts";
import { DEFAULT_API_BASE_PATH, endpointPathOf } from "./api-group.ts";
import type {
  ApiBodyMeta,
  ApiCallbackMeta,
  ApiExternalDocs,
  ApiGroupMeta,
  ApiHeaderMeta,
  ApiInfo,
  ApiParamMeta,
  ApiRouteMeta,
  ApiSchema,
  ApiSecurity,
  ApiServer,
  ApiTag,
  ApiWebhookMeta,
  HttpMethod,
  ParamLocation,
} from "./api-meta.ts";
import { responseStatusOf } from "./content.ts";
import { paramSerializationOf } from "./param.ts";
import { statusErrorDeclarationOf, statusTextOf, type StatusErrorClass } from "./status-error.ts";

/** 一段 JSON Schema（`z.toJSONSchema` 的产物与静态 schema 都是这一形态）。 */
export type JsonSchema = Readonly<Record<string, unknown>>;

/** OpenAPI Media Type Object。 */
export interface OpenApiMediaType {
  readonly schema?: JsonSchema;
}

/** OpenAPI Parameter Object。 */
export interface OpenApiParameter {
  readonly name: string;
  readonly in: ParamLocation;
  readonly required: boolean;
  readonly description?: string;
  readonly deprecated?: boolean;
  readonly style: string;
  readonly explode: boolean;
  readonly schema: JsonSchema;
}

/** OpenAPI Header Object。 */
export interface OpenApiHeader {
  readonly description?: string;
  readonly deprecated?: boolean;
  readonly schema: JsonSchema;
}

/** OpenAPI Response Object。 */
export interface OpenApiResponse {
  readonly description: string;
  readonly headers?: Readonly<Record<string, OpenApiHeader>>;
  readonly content?: Readonly<Record<string, OpenApiMediaType>>;
}

/** OpenAPI Request Body Object。 */
export interface OpenApiRequestBody {
  readonly required?: boolean;
  readonly description?: string;
  readonly content: Readonly<Record<string, OpenApiMediaType>>;
}

/** 一个 callback 的表达式表：`{ [expression]: PathItem }`。 */
export type OpenApiCallbackObject = Readonly<Record<string, OpenApiPathItem>>;

/** 一个路径（或 webhook）上的方法表：键是方法小写。 */
export type OpenApiPathItem = Readonly<Partial<Record<Lowercase<HttpMethod>, OpenApiOperation>>>;

/** OpenAPI Operation Object（callbacks / webhooks 里的 operation 也是这一形态）。 */
export interface OpenApiOperation {
  readonly operationId: string;
  readonly summary?: string;
  readonly description?: string;
  readonly tags?: readonly string[];
  readonly deprecated?: boolean;
  readonly security?: ApiSecurity;
  readonly externalDocs?: ApiExternalDocs;
  readonly parameters?: readonly OpenApiParameter[];
  readonly requestBody?: OpenApiRequestBody;
  readonly responses: Readonly<Record<string, OpenApiResponse>>;
  readonly callbacks?: Readonly<Record<string, OpenApiCallbackObject>>;
}

/** OpenAPI Components Object（本导出只用 `schemas`）。 */
export interface OpenApiComponents {
  readonly schemas: Readonly<Record<string, JsonSchema>>;
}

/** 一份 OpenAPI 3.1 文档。 */
export interface OpenApiDocument {
  readonly openapi: "3.1.0";
  readonly info: ApiInfo;
  readonly servers?: readonly ApiServer[];
  readonly tags?: readonly ApiTag[];
  readonly security?: ApiSecurity;
  readonly paths: Readonly<Record<string, OpenApiPathItem>>;
  readonly webhooks?: Readonly<Record<string, OpenApiPathItem>>;
  readonly components: OpenApiComponents;
}

/** 导出的可选项：基路径与文档级覆盖。 */
export interface OpenApiOptions {
  readonly basePath?: string | undefined;
  readonly info?: Partial<ApiInfo> | undefined;
  readonly servers?: readonly ApiServer[] | undefined;
}

const DEFS_PREFIX = "#/$defs/";
const SCHEMAS_PREFIX = "#/components/schemas/";

/** 失败响应的体统一引用它（`components.schemas` 里恒有这一份）。 */
const ERROR_RESPONSE_REF: JsonSchema = { $ref: SCHEMAS_PREFIX + "ErrorResponse" };

/**
 * 二进制体的 schema。
 * `Content.Bytes` 的 schema 是 `z.custom<Uint8Array>`，导不出 JSON Schema；OpenAPI 的口径是 binary string。
 */
const BINARY_SCHEMA: JsonSchema = { type: "string", format: "binary" };

/** 错误描述符的静态 JSON Schema（与 `StatusErrorDescriptor` 类型一一对应，自引用走 `$ref`）。 */
const STATUS_ERROR_DESCRIPTOR_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    code: { type: "string" },
    message: { type: "string" },
    description: { type: "string" },
    location: { type: "string", enum: ["path", "query", "header", "cookie", "body"] },
    pointer: { type: "string" },
    source: { type: "string" },
    errors: {
      type: "array",
      items: { $ref: SCHEMAS_PREFIX + "StatusErrorDescriptor" },
    },
  },
  required: ["code", "message"],
  additionalProperties: false,
};

/** 统一失败响应体的静态 JSON Schema（`ErrorResponse`）。 */
const ERROR_RESPONSE_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    code: { type: "number" },
    msg: { type: "string" },
    errors: {
      type: "array",
      items: { $ref: SCHEMAS_PREFIX + "StatusErrorDescriptor" },
    },
  },
  required: ["code", "msg", "errors"],
  additionalProperties: false,
};

/** 2xx / 3xx 的状态短语（`statusTextOf` 只覆盖 4xx/5xx 的错误码）。 */
const STATUS_PHRASES: Readonly<Record<number, string>> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  206: "Partial Content",
  301: "Moved Permanently",
  302: "Found",
  303: "See Other",
  304: "Not Modified",
};

/** 一个状态码的短语（缺省响应的 description）。 */
function statusPhraseOf(status: number): string {
  return STATUS_PHRASES[status] ?? statusTextOf(status);
}

/** 文档里的 schema 表：`components.schemas` 的构建期形态。 */
type SchemaTable = Map<string, JsonSchema>;

/**
 * 导出一份 OpenAPI 3.1 文档。
 * @param contracts - 参与导出的契约类（每个自带 `@ApiGroup`，group / version 从元数据读）。
 * @param options - 基路径（缺省 `/api`）与文档级覆盖。
 * @returns OpenAPI 3.1 文档。
 * @throws 任一契约没有 `@ApiGroup`、`method + path` 重复且 operationId 不同、同名 schema 内容不同。
 */
export function openApiDocumentOf(
  contracts: readonly Function[],
  options: OpenApiOptions = {},
): OpenApiDocument {
  const declared = contracts.map((contract) => ({
    owner: contract.name,
    meta: apiContractOf(contract),
  }));
  const metas = declared.map((entry) => entry.meta);
  const basePath = options.basePath ?? DEFAULT_API_BASE_PATH;
  const schemas = staticSchemas();
  const paths: Record<string, Record<string, OpenApiOperation>> = {};
  const occupied = new Map<string, string>();
  const webhooks: Record<string, Record<string, OpenApiOperation>> = {};
  const webhooksOccupied = new Map<string, string>();

  for (const entry of declared) {
    for (const route of entry.meta.routes) {
      const path = endpointPathOf(basePath, entry.meta.group, route.path);
      const by = entry.owner + "." + route.operationId;
      const slot = route.method + " " + path;
      const takenBy = occupied.get(slot);
      if (takenBy !== undefined && takenBy !== by) {
        throw new Error(
          'openapi: "' +
            slot +
            '" 被声明了两次（"' +
            takenBy +
            '" 与 "' +
            by +
            '"）；删掉或改名其中一个',
        );
      }
      occupied.set(slot, by);
      const item = paths[path] ?? (paths[path] = {});
      item[route.method.toLowerCase()] = routeOperationOf(route, schemas);
    }
    for (const webhook of entry.meta.webhooks) {
      const by = entry.owner + ".webhooks." + webhook.name;
      const slot = webhook.name + " " + webhook.method;
      const takenBy = webhooksOccupied.get(slot);
      if (takenBy !== undefined && takenBy !== by) {
        throw new Error(
          'openapi: webhook "' +
            webhook.name +
            '"（' +
            webhook.method +
            '）被声明了两次（"' +
            takenBy +
            '" 与 "' +
            by +
            '"）',
        );
      }
      webhooksOccupied.set(slot, by);
      const item = webhooks[webhook.name] ?? (webhooks[webhook.name] = {});
      item[webhook.method.toLowerCase()] = webhookOperationOf(webhook, schemas);
    }
  }

  const servers = options.servers ?? firstOf(metas, (meta) => meta.servers);
  const tags = tagsOf(metas);
  const security = firstOf(metas, (meta) => meta.security);
  return {
    openapi: "3.1.0",
    info: infoOf(metas, options.info),
    ...(servers === undefined ? {} : { servers }),
    ...(tags === undefined ? {} : { tags }),
    ...(security === undefined ? {} : { security }),
    paths,
    ...(Object.keys(webhooks).length === 0 ? {} : { webhooks }),
    components: { schemas: Object.fromEntries(schemas) },
  };
}

/** 文档恒有的两个 schema（错误描述符与统一失败体）。 */
function staticSchemas(): SchemaTable {
  const schemas: SchemaTable = new Map();
  schemas.set("ErrorResponse", ERROR_RESPONSE_SCHEMA);
  schemas.set("StatusErrorDescriptor", STATUS_ERROR_DESCRIPTOR_SCHEMA);
  return schemas;
}

/** 一个 operation 的元数据里与「位置」无关的那部分（callback / webhook 只用到这些）。 */
interface OperationParts {
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly request?: ApiBodyMeta | undefined;
  readonly response: ApiBodyMeta;
  readonly errors: readonly StatusErrorClass[];
}

function routeOperationOf(route: ApiRouteMeta, schemas: SchemaTable): OpenApiOperation {
  const parameters = route.params.map((param) => parameterOf(param, schemas));
  const requestBody =
    route.request === undefined ? undefined : requestBodyOf(route.request, schemas);
  const callbacks = callbacksOf(route, schemas);
  return {
    operationId: route.operationId,
    ...(route.summary === undefined ? {} : { summary: route.summary }),
    ...(route.description === undefined ? {} : { description: route.description }),
    ...(route.tags === undefined ? {} : { tags: route.tags }),
    ...(route.deprecated === undefined ? {} : { deprecated: route.deprecated }),
    ...(route.security === undefined ? {} : { security: route.security }),
    ...(route.externalDocs === undefined ? {} : { externalDocs: route.externalDocs }),
    ...(parameters.length === 0 ? {} : { parameters }),
    ...(requestBody === undefined ? {} : { requestBody }),
    responses: responsesOf(route.response, route.errors, schemas),
    ...(callbacks === undefined ? {} : { callbacks }),
  };
}

function bareOperationOf(
  operationId: string,
  parts: OperationParts,
  schemas: SchemaTable,
): OpenApiOperation {
  const requestBody =
    parts.request === undefined ? undefined : requestBodyOf(parts.request, schemas);
  return {
    operationId,
    ...(parts.summary === undefined ? {} : { summary: parts.summary }),
    ...(parts.description === undefined ? {} : { description: parts.description }),
    ...(requestBody === undefined ? {} : { requestBody }),
    responses: responsesOf(parts.response, parts.errors, schemas),
  };
}

function webhookOperationOf(webhook: ApiWebhookMeta, schemas: SchemaTable): OpenApiOperation {
  return bareOperationOf(webhook.name, webhook, schemas);
}

function callbacksOf(
  route: ApiRouteMeta,
  schemas: SchemaTable,
): Readonly<Record<string, OpenApiCallbackObject>> | undefined {
  if (route.callbacks.length === 0) return undefined;
  const out: Record<string, OpenApiCallbackObject> = {};
  for (const callback of route.callbacks) {
    out[callback.name] = callbackObjectOf(route.operationId, callback, schemas);
  }
  return out;
}

function callbackObjectOf(
  parentOperationId: string,
  callback: ApiCallbackMeta,
  schemas: SchemaTable,
): OpenApiCallbackObject {
  const operation = bareOperationOf(parentOperationId + "." + callback.name, callback, schemas);
  const item: Record<string, OpenApiOperation> = {};
  item[callback.method.toLowerCase()] = operation;
  return { [callback.expression]: item };
}

function parameterOf(param: ApiParamMeta, schemas: SchemaTable): OpenApiParameter {
  const serialization = paramSerializationOf(param);
  const schema = jsonSchemaOf(param.schema, schemas, param.location + " 参数 " + param.name);
  // query 的对象参数走 deepObject（线上形态 `name[k]=v`），其余按共享的序列化规则。
  const deep = param.location === "query" && schema["type"] === "object";
  return {
    name: param.name,
    in: param.location,
    required: param.required,
    ...(param.description === undefined ? {} : { description: param.description }),
    ...(param.deprecated === undefined ? {} : { deprecated: param.deprecated }),
    style: deep ? "deepObject" : serialization.style,
    explode: deep ? true : serialization.explode,
    schema,
  };
}

function requestBodyOf(body: ApiBodyMeta, schemas: SchemaTable): OpenApiRequestBody {
  return {
    required: true,
    ...(body.description === undefined ? {} : { description: body.description }),
    content: { [body.contentType]: mediaTypeOf(body, schemas) },
  };
}

function responsesOf(
  response: ApiBodyMeta,
  errors: readonly StatusErrorClass[],
  schemas: SchemaTable,
): Readonly<Record<string, OpenApiResponse>> {
  const out: Record<string, OpenApiResponse> = {};
  const status = responseStatusOf(response);
  out[String(status)] = responseOf(response, status, schemas);
  for (const error of errors) {
    const declared = statusErrorDeclarationOf(error);
    const key = String(declared.status);
    // 同一个状态码只出一次：错误类可以多个共用 400，文档里只留第一条的描述。
    if (out[key] !== undefined) continue;
    out[key] = {
      description: declared.description,
      content: { "application/json": { schema: ERROR_RESPONSE_REF } },
    };
  }
  return out;
}

function responseOf(body: ApiBodyMeta, status: number, schemas: SchemaTable): OpenApiResponse {
  const headers = body.headers === undefined ? undefined : headersOf(body.headers, schemas);
  return {
    description: body.description ?? statusPhraseOf(status),
    ...(headers === undefined ? {} : { headers }),
    ...(body.kind === "empty"
      ? {}
      : { content: { [body.contentType]: mediaTypeOf(body, schemas) } }),
  };
}

function headersOf(
  headers: Readonly<Record<string, ApiHeaderMeta>>,
  schemas: SchemaTable,
): Readonly<Record<string, OpenApiHeader>> {
  const out: Record<string, OpenApiHeader> = {};
  for (const [name, meta] of Object.entries(headers)) {
    out[name] = {
      schema: jsonSchemaOf(meta.schema, schemas, "响应头 " + name),
      ...(meta.description === undefined ? {} : { description: meta.description }),
      ...(meta.deprecated === undefined ? {} : { deprecated: meta.deprecated }),
    };
  }
  return out;
}

function mediaTypeOf(body: ApiBodyMeta, schemas: SchemaTable): OpenApiMediaType {
  if (body.kind === "bytes") return { schema: BINARY_SCHEMA };
  const schema = body.schema;
  if (schema === undefined) return {};
  return { schema: jsonSchemaOf(schema, schemas, body.contentType + " 的 body") };
}

/**
 * 一个 zod schema → JSON Schema（Draft 2020-12），定义提升进 `components.schemas`。
 * @param schema - zod schema。
 * @param schemas - 文档的 schema 表（就地写入提升出来的命名 schema）。
 * @param what - 出错文案里的位置说明。
 * @returns 该 schema 的 JSON Schema（引用已改写成 `#/components/schemas/X`）。
 */
function jsonSchemaOf(schema: ApiSchema, schemas: SchemaTable, what: string): JsonSchema {
  let raw: unknown;
  try {
    raw = z.toJSONSchema(schema, { target: "draft-2020-12" });
  } catch (error) {
    throw new Error("openapi: " + what + " 的 schema 导不出 JSON Schema：" + messageOf(error), {
      cause: error,
    });
  }
  return recordOf(hoist(raw, schemas), what + " 的 JSON Schema");
}

/** 把 `$defs` 提升进 schema 表，并把 `#/$defs/X` 改写成 `#/components/schemas/X`（同时剥掉 `$schema`）。 */
function hoist(value: unknown, schemas: SchemaTable): unknown {
  if (Array.isArray(value)) return value.map((entry: unknown) => hoist(entry, schemas));
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "$schema") continue;
    if (key === "$defs") {
      hoistDefs(entry, schemas);
      continue;
    }
    if (key === "$ref" && typeof entry === "string" && entry.startsWith(DEFS_PREFIX)) {
      out["$ref"] = SCHEMAS_PREFIX + entry.slice(DEFS_PREFIX.length);
      continue;
    }
    out[key] = hoist(entry, schemas);
  }
  return out;
}

function hoistDefs(defs: unknown, schemas: SchemaTable): void {
  const record = recordOf(defs, "schema 的 $defs");
  for (const [name, definition] of Object.entries(record)) {
    defineOnce(schemas, name, recordOf(hoist(definition, schemas), 'schema "' + name + '"'));
  }
}

/**
 * 往 schema 表里放一份命名 schema：同名同内容只留一份，同名不同内容直接抛。
 * @param schemas - schema 表。
 * @param name - `components.schemas` 的键。
 * @param definition - 该 schema 的 JSON Schema。
 * @throws 同名 schema 已存在且内容不同。
 */
function defineOnce(schemas: SchemaTable, name: string, definition: JsonSchema): void {
  const existing = schemas.get(name);
  if (existing === undefined) {
    schemas.set(name, definition);
    return;
  }
  if (canonicalOf(existing) !== canonicalOf(definition)) {
    throw new Error(
      'openapi: 有两个内容不同的 schema 都叫 "' +
        name +
        '"；它们会被提升到同一个 components.schemas 键，改掉其中一个的 id',
    );
  }
}

/** 键序无关的规范化文本（比「同名 schema 的内容是不是同一份」）。 */
function canonicalOf(value: unknown): string {
  if (Array.isArray(value))
    return "[" + value.map((entry: unknown) => canonicalOf(entry)).join(",") + "]";
  if (!isRecord(value)) return JSON.stringify(value) ?? "undefined";
  const entries = Object.entries(value).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  return (
    "{" +
    entries.map(([key, entry]) => JSON.stringify(key) + ":" + canonicalOf(entry)).join(",") +
    "}"
  );
}

function infoOf(metas: readonly ApiGroupMeta[], override: Partial<ApiInfo> | undefined): ApiInfo {
  const first = metas[0];
  // 优先级：`@ApiGroup` 的 summary / description < api-group 的 `info` < 调用方给的 `options.info`。
  const groupInfo: Partial<ApiInfo> =
    first === undefined
      ? {}
      : {
          ...(first.summary === undefined ? {} : { summary: first.summary }),
          ...(first.description === undefined ? {} : { description: first.description }),
        };
  const merged: Partial<ApiInfo> = {
    ...groupInfo,
    ...firstOf(metas, (meta) => meta.info),
    ...override,
  };
  return {
    title: merged.title ?? defaultTitleOf(first),
    version: merged.version ?? first?.group.version ?? "0.0.0",
    ...(merged.summary === undefined ? {} : { summary: merged.summary }),
    ...(merged.description === undefined ? {} : { description: merged.description }),
    ...(merged.termsOfService === undefined ? {} : { termsOfService: merged.termsOfService }),
    ...(merged.contact === undefined ? {} : { contact: merged.contact }),
    ...(merged.license === undefined ? {} : { license: merged.license }),
  };
}

function defaultTitleOf(first: ApiGroupMeta | undefined): string {
  if (first === undefined) return "API";
  return first.group.group + "/" + first.group.version;
}

function tagsOf(metas: readonly ApiGroupMeta[]): readonly ApiTag[] | undefined {
  const byName = new Map<string, ApiTag>();
  for (const meta of metas) {
    for (const tag of meta.tags ?? []) {
      if (!byName.has(tag.name)) byName.set(tag.name, tag);
    }
  }
  return byName.size === 0 ? undefined : [...byName.values()];
}

function firstOf<T>(
  metas: readonly ApiGroupMeta[],
  pick: (meta: ApiGroupMeta) => T | undefined,
): T | undefined {
  for (const meta of metas) {
    const value = pick(meta);
    if (value !== undefined) return value;
  }
  return undefined;
}
