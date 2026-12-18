/**
 * openapi 导出：一份测试契约（@ApiGroup + @ApiRoute + 中间件 + callbacks + webhooks）导出文档后逐字段断言。
 *
 * 判据四条：paths 带 `/api/{group}/{version}` 前缀；operation 的每个面（参数 / body / 响应 / 错误 / callbacks /
 * webhooks）逐字段对齐声明；`components.schemas` 有静态的两份与命名提升的那些；文档里每个 `$ref` 都能从根解析。
 */
import { isRecord } from "@morlay/zephyr-app/contract";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { z } from "zod";
import { ApiGroup, ApiRoute, type CallbackSendersOf } from "../api-annotation.ts";
import { Content, HeaderDecl, type BodyDecl } from "../content.ts";
import { ApiMiddleware } from "../middleware.ts";
import {
  openApiDocumentOf,
  type JsonSchema,
  type OpenApiDocument,
  type OpenApiOperation,
  type OpenApiParameter,
  type OpenApiPathItem,
} from "../openapi.ts";
import { Param } from "../param.ts";
import { noContent, ok, stream, type ApiResult } from "../result.ts";
import { StatusError, statusErrors } from "../status-error.ts";

/** 条目 id（命名 schema：会被提升到 components.schemas，用到处变成 $ref）。 */
const ItemId = z.string().min(1).meta({ id: "ItemId" });
/** 条目事件（SSE 的帧、webhook 与 callback 的体共用）。 */
const ItemEvent = z.object({ id: ItemId, title: z.string() }).meta({ id: "ItemEvent" });
/** 条目（响应体）。 */
const Item = z
  .object({ id: ItemId, title: z.string(), tags: z.array(z.string()).optional() })
  .meta({ id: "Item" });
/** 建条目的入参（请求体）。 */
const ItemInput = z
  .object({ title: z.string(), tags: z.array(z.string()).optional() })
  .meta({ id: "ItemInput" });

/** 业务错误：409（文档里带自己的 description）。 */
class DemoConflict extends StatusError {
  override get status(): number {
    return 409;
  }

  override get code(): string {
    return "DEMO_CONFLICT";
  }

  override get description(): string {
    return "条目冲突";
  }

  constructor(message = "条目冲突") {
    super(message);
  }
}

/** 与 `BadRequest` 同为 400 的错误：文档里同一个状态码只出现一次（留先声明的那个）。 */
class DemoBadInput extends StatusError {
  override get status(): number {
    return 400;
  }

  override get code(): string {
    return "DEMO_BAD_INPUT";
  }

  override get description(): string {
    return "条目输入不合法";
  }

  constructor(message = "条目输入不合法") {
    super(message);
  }
}

/** api-group 级中间件：它的 header 输入会并进该 api-group 内每个 operation 的参数面。 */
@ApiMiddleware({
  input: { tenant: Param.Header.Optional(z.string(), { name: "x-tenant", description: "租户" }) },
  errors: [statusErrors.Unauthorized],
})
class TenantGuard {}

/** 没有自己参数 / 没有 callbacks 的占位类型（装饰器的签名守卫要求键与方法签名一一对齐）。 */
// oxlint-disable-next-line typescript/no-generated-empty-object-type -- 零参数的契约方法签名就是 `{}`（守卫按结构比对结构，占位类型必须解析成 `{}`）
type NoParams = Record<never, never>;
// oxlint-disable-next-line typescript/no-generated-empty-object-type -- 同上：没有 callbacks 的 operation，第二参就是 `CallbackSendersOf<{}>` = `{}`
type NoCallbacks = CallbackSendersOf<NoParams>;

/** `removeItem` 的 callbacks 发送器表（形状对齐声明的 `onRemoved`）。 */
type RemoveCallbacks = CallbackSendersOf<{
  readonly onRemoved: {
    readonly expression: string;
    readonly method: "POST";
    readonly body: BodyDecl<"json", typeof ItemEvent>;
  };
}>;

interface ReadParams {
  id: string;
  verbose?: boolean | undefined;
  tags?: string[] | undefined;
  filter?: { owner: string; state: "open" | "closed" } | undefined;
  trace?: string | undefined;
  session?: string | undefined;
}

interface CreateParams {
  body: z.output<typeof ItemInput>;
}

interface ItemParams {
  id: string;
}

/** 一条 SSE 帧流（导出只读元数据，实现不参与用例）。 */
async function* itemFrames(): AsyncGenerator<z.output<typeof ItemEvent>> {
  yield { id: "item-1", title: "第一帧" };
}

@ApiGroup("demo", "v1", {
  summary: "示例 api-group",
  info: { title: "Demo API", description: "演示用的契约" },
  tags: [{ name: "items", description: "条目" }],
  servers: [{ url: "http://127.0.0.1:7331", description: "本机" }],
  security: [{ bearer: [] }],
  middleware: [TenantGuard],
  webhooks: {
    itemChanged: {
      method: "POST",
      summary: "条目变更",
      description: "条目变了就通知调用方",
      body: Content.Json(ItemEvent),
      output: Content.Empty(),
      errors: [statusErrors.Internal],
    },
  },
})
class DemoContract {
  @ApiRoute({
    method: "GET",
    path: "/items/{id}",
    summary: "读一个条目",
    description: "按 id 读条目详情",
    tags: ["items"],
    deprecated: true,
    security: [{ bearer: [] }],
    externalDocs: { url: "https://example.com/items", description: "条目文档" },
    input: {
      id: Param.Path(ItemId, { description: "条目 id" }),
      verbose: Param.Query.Optional(z.boolean(), { description: "详细模式" }),
      tags: Param.Query.Optional(z.array(z.string())),
      filter: Param.Query.Optional(
        z.object({ owner: z.string(), state: z.enum(["open", "closed"]) }),
      ),
      trace: Param.Header.Optional(z.string(), { name: "x-trace", deprecated: true }),
      session: Param.Cookie.Optional(z.string()),
    },
    output: Content.Json(Item, "条目详情"),
    errors: [statusErrors.NotFound, DemoConflict],
  })
  async readItem(
    params: ReadParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<z.output<typeof Item>>> {
    if (callbacks === undefined) throw new Error("测试契约：callbacks 不会缺");
    return ok({ id: params.id, title: "标题" });
  }

  @ApiRoute({
    method: "POST",
    path: "/items",
    summary: "建一个条目",
    tags: ["items"],
    input: { body: Content.Json(ItemInput) },
    output: {
      content: Content.Json(Item),
      status: 201,
      headers: { "x-request-id": HeaderDecl(z.string(), { description: "请求号" }) },
    },
    errors: [statusErrors.BadRequest, DemoBadInput],
  })
  async createItem(
    params: CreateParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<z.output<typeof Item>>> {
    if (callbacks === undefined) throw new Error("测试契约：callbacks 不会缺");
    return ok({ id: "item-1", title: params.body.title }, { status: 201 });
  }

  @ApiRoute({
    method: "GET",
    path: "/items/events",
    summary: "订阅条目事件",
    output: Content.Sse(ItemEvent, "帧是 ItemEvent"),
    errors: [statusErrors.Unauthorized],
  })
  async watchItems(
    params: NoParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<AsyncIterable<z.output<typeof ItemEvent>>>> {
    if (params === undefined || callbacks === undefined) throw new Error("测试契约：参数不会缺");
    return stream(itemFrames());
  }

  @ApiRoute({
    method: "GET",
    path: "/items/{id}/raw",
    summary: "拿原始字节",
    input: { id: Param.Path(ItemId) },
    output: Content.Bytes("application/octet-stream", "原始字节"),
  })
  async downloadItem(params: ItemParams, callbacks: NoCallbacks): Promise<ApiResult<Uint8Array>> {
    if (callbacks === undefined) throw new Error("测试契约：callbacks 不会缺");
    const bytes = new Uint8Array([1, 2, 3]);
    if (params.id === "") throw new Error("测试契约：id 不能为空");
    return ok(bytes, { headers: { "content-type": "application/octet-stream" } });
  }

  @ApiRoute({
    method: "GET",
    path: "/notice",
    summary: "一句话提示",
    output: Content.Text("纯文本提示"),
  })
  async getNotice(params: NoParams, callbacks: NoCallbacks): Promise<ApiResult<string>> {
    if (params === undefined || callbacks === undefined) throw new Error("测试契约：参数不会缺");
    return ok("提示");
  }

  @ApiRoute({
    method: "DELETE",
    path: "/items/{id}",
    summary: "删一个条目",
    tags: ["items"],
    input: { id: Param.Path(ItemId) },
    output: Content.Empty(),
    errors: [statusErrors.NotFound],
    callbacks: {
      onRemoved: {
        expression: "{$request.body#/callbackUrl}",
        method: "POST",
        summary: "通知回调",
        body: Content.Json(ItemEvent),
        output: Content.Empty(),
        errors: [statusErrors.Internal],
      },
    },
  })
  async removeItem(params: ItemParams, callbacks: RemoveCallbacks): Promise<ApiResult<void>> {
    if (params.id === "" || callbacks.onRemoved === undefined)
      throw new Error("测试契约：id 不能为空");
    return noContent();
  }
}

// 与 DemoContract 撞同一 method + path，但 operationId 不同：导出必须抛，不许静默覆盖。
@ApiGroup("demo", "v1")
class DuplicateContract {
  @ApiRoute({
    method: "GET",
    path: "/items/{id}",
    input: { id: Param.Path(z.string()) },
    output: Content.Json(z.string()),
  })
  async readItemAgain(params: ItemParams, callbacks: NoCallbacks): Promise<ApiResult<string>> {
    if (callbacks === undefined) throw new Error("测试契约：callbacks 不会缺");
    return ok(params.id);
  }
}

/** 撞 id 的两份不同 schema（导出必须抛）。 */
const ClashA = z.object({ a: z.string() }).meta({ id: "Clash" });
const ClashB = z.object({ b: z.number() }).meta({ id: "Clash" });
/** 与 ClashA 同名同内容（只留一份，不抛）。 */
const ClashACopy = z.object({ a: z.string() }).meta({ id: "Clash" });

@ApiGroup("clash", "v1")
class ClashContract {
  @ApiRoute({ method: "GET", path: "/a", output: Content.Json(ClashA) })
  async getA(
    params: NoParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<z.output<typeof ClashA>>> {
    if (params === undefined || callbacks === undefined) throw new Error("测试契约：参数不会缺");
    return ok({ a: "1" });
  }

  @ApiRoute({ method: "GET", path: "/c", output: Content.Json(ClashACopy) })
  async getC(
    params: NoParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<z.output<typeof ClashACopy>>> {
    if (params === undefined || callbacks === undefined) throw new Error("测试契约：参数不会缺");
    return ok({ a: "1" });
  }
}

@ApiGroup("clash", "v1")
class ClashDiffContract {
  @ApiRoute({ method: "GET", path: "/b", output: Content.Json(ClashB) })
  async getB(
    params: NoParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<z.output<typeof ClashB>>> {
    if (params === undefined || callbacks === undefined) throw new Error("测试契约：参数不会缺");
    return ok({ b: 1 });
  }
}

/** 从文档里取一个 operation（取不到就抛，别让断言在 undefined 上静默通过）。 */
function operationAt(
  doc: OpenApiDocument,
  path: string,
  method: keyof OpenApiPathItem,
): OpenApiOperation {
  const item = doc.paths[path];
  if (item === undefined) throw new Error("文档里没有路径：" + path);
  const operation = item[method];
  if (operation === undefined) {
    throw new Error("路径 " + path + " 上没有 " + method + " operation");
  }
  return operation;
}

/** 从 operation 里按线上名取一个参数。 */
function parameterOf(operation: OpenApiOperation, name: string): OpenApiParameter {
  const found = (operation.parameters ?? []).find((parameter) => parameter.name === name);
  if (found === undefined) {
    throw new Error("operation " + operation.operationId + " 上没有参数 " + name);
  }
  return found;
}

/** 收集文档里所有 `$ref`。 */
function refsOf(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const entry of value) refsOf(entry, out);
    return out;
  }
  if (!isRecord(value)) return out;
  for (const [key, entry] of Object.entries(value)) {
    if (key === "$ref" && typeof entry === "string") {
      out.push(entry);
      continue;
    }
    refsOf(entry, out);
  }
  return out;
}

/** 按 JSON Pointer（`#/a/b`）从根解析一个引用。 */
function resolvePointer(root: unknown, ref: string): unknown {
  if (!ref.startsWith("#/")) return undefined;
  let current: unknown = root;
  for (const raw of ref.slice(2).split("/")) {
    const segment = raw.replace(/~1/gu, "/").replace(/~0/gu, "~");
    if (!isRecord(current)) return undefined;
    current = current[segment];
  }
  return current;
}

/** 取 `components.schemas` 里的一份 schema。 */
function schemaOf(doc: OpenApiDocument, name: string): JsonSchema {
  const schema = doc.components.schemas[name];
  if (schema === undefined) throw new Error("components.schemas 里没有 " + name);
  return schema;
}

describe("openapi 导出", () => {
  test("文档根：openapi / info / servers / tags / security", () => {
    const doc = openApiDocumentOf([DemoContract]);
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.info).toEqual({
      title: "Demo API",
      version: "v1",
      summary: "示例 api-group",
      description: "演示用的契约",
    });
    expect(doc.servers).toEqual([{ url: "http://127.0.0.1:7331", description: "本机" }]);
    expect(doc.tags).toEqual([{ name: "items", description: "条目" }]);
    expect(doc.security).toEqual([{ bearer: [] }]);
  });

  test("paths：键带 /api/{group}/{version} 前缀，method 小写", () => {
    const doc = openApiDocumentOf([DemoContract]);
    expect(Object.keys(doc.paths).sort()).toEqual([
      "/api/demo/v1/items",
      "/api/demo/v1/items/events",
      "/api/demo/v1/items/{id}",
      "/api/demo/v1/items/{id}/raw",
      "/api/demo/v1/notice",
    ]);
    const item = doc.paths["/api/demo/v1/items/{id}"];
    expect(Object.keys(item ?? {}).sort()).toEqual(["delete", "get"]);
  });

  test("GET operation：operationId / 元信息 / 参数面（含中间件的 header 与 deepObject）", () => {
    const doc = openApiDocumentOf([DemoContract]);
    const operation = operationAt(doc, "/api/demo/v1/items/{id}", "get");
    expect(operation.operationId).toBe("readItem");
    expect(operation.summary).toBe("读一个条目");
    expect(operation.description).toBe("按 id 读条目详情");
    expect(operation.tags).toEqual(["items"]);
    expect(operation.deprecated).toBe(true);
    expect(operation.security).toEqual([{ bearer: [] }]);
    expect(operation.externalDocs).toEqual({
      url: "https://example.com/items",
      description: "条目文档",
    });
    expect(operation.requestBody).toBeUndefined();
    expect((operation.parameters ?? []).map((p) => p.in + ":" + p.name)).toEqual([
      "header:x-tenant",
      "path:id",
      "query:verbose",
      "query:tags",
      "query:filter",
      "header:x-trace",
      "cookie:session",
    ]);
    expect(parameterOf(operation, "x-tenant")).toEqual({
      name: "x-tenant",
      in: "header",
      required: false,
      description: "租户",
      style: "simple",
      explode: false,
      schema: { type: "string" },
    });
    expect(parameterOf(operation, "id")).toEqual({
      name: "id",
      in: "path",
      required: true,
      description: "条目 id",
      style: "simple",
      explode: false,
      schema: { $ref: "#/components/schemas/ItemId" },
    });
    expect(parameterOf(operation, "verbose")).toEqual({
      name: "verbose",
      in: "query",
      required: false,
      description: "详细模式",
      style: "form",
      explode: true,
      schema: { type: "boolean" },
    });
    expect(parameterOf(operation, "tags")).toEqual({
      name: "tags",
      in: "query",
      required: false,
      style: "form",
      explode: true,
      schema: { type: "array", items: { type: "string" } },
    });
    const filter = parameterOf(operation, "filter");
    expect(filter.style).toBe("deepObject");
    expect(filter.explode).toBe(true);
    expect(filter.schema["type"]).toBe("object");
    expect(filter.schema["required"]).toEqual(["owner", "state"]);
    expect(parameterOf(operation, "x-trace")).toEqual({
      name: "x-trace",
      in: "header",
      required: false,
      deprecated: true,
      style: "simple",
      explode: false,
      schema: { type: "string" },
    });
    expect(parameterOf(operation, "session")).toEqual({
      name: "session",
      in: "cookie",
      required: false,
      style: "form",
      explode: false,
      schema: { type: "string" },
    });
  });

  test("responses：成功响应带描述，错误统一 $ref 到 ErrorResponse 且同状态码只一次", () => {
    const doc = openApiDocumentOf([DemoContract]);
    const operation = operationAt(doc, "/api/demo/v1/items/{id}", "get");
    expect(operation.responses).toEqual({
      "200": {
        description: "条目详情",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Item" } } },
      },
      "401": {
        description: "未认证",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
      "404": {
        description: "资源不存在",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
      "409": {
        description: "条目冲突",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
    });
  });

  test("POST：requestBody 与 201 响应头；同状态码的两个错误只留先声明的那个", () => {
    const doc = openApiDocumentOf([DemoContract]);
    const operation = operationAt(doc, "/api/demo/v1/items", "post");
    expect(operation.operationId).toBe("createItem");
    // 中间件的 header 输入并进每个 operation：这个 operation 自己没有参数。
    expect((operation.parameters ?? []).map((p) => p.name)).toEqual(["x-tenant"]);
    expect(operation.requestBody).toEqual({
      required: true,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ItemInput" } } },
    });
    expect(operation.responses).toEqual({
      "201": {
        description: "Created",
        headers: {
          "x-request-id": { schema: { type: "string" }, description: "请求号" },
        },
        content: { "application/json": { schema: { $ref: "#/components/schemas/Item" } } },
      },
      "400": {
        description: "请求不合法",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
      "401": {
        description: "未认证",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
    });
  });

  test("SSE：text/event-stream 的 schema 指向帧 schema", () => {
    const doc = openApiDocumentOf([DemoContract]);
    const operation = operationAt(doc, "/api/demo/v1/items/events", "get");
    expect((operation.parameters ?? []).map((p) => p.name)).toEqual(["x-tenant"]);
    expect(operation.responses).toEqual({
      "200": {
        description: "帧是 ItemEvent",
        content: { "text/event-stream": { schema: { $ref: "#/components/schemas/ItemEvent" } } },
      },
      "401": {
        description: "未认证",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
    });
  });

  test("text / bytes 响应：text/plain 与 binary string 的 schema", () => {
    const doc = openApiDocumentOf([DemoContract]);
    const notice = operationAt(doc, "/api/demo/v1/notice", "get");
    expect(notice.responses).toEqual({
      "200": {
        description: "纯文本提示",
        content: { "text/plain": { schema: { type: "string" } } },
      },
      "401": {
        description: "未认证",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
    });
    const raw = operationAt(doc, "/api/demo/v1/items/{id}/raw", "get");
    expect(raw.responses).toEqual({
      "200": {
        description: "原始字节",
        content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } },
      },
      "401": {
        description: "未认证",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
    });
  });

  test("空体响应 204 与 callbacks 的 operation-like", () => {
    const doc = openApiDocumentOf([DemoContract]);
    const operation = operationAt(doc, "/api/demo/v1/items/{id}", "delete");
    expect(operation.operationId).toBe("removeItem");
    expect(operation.responses).toEqual({
      "204": { description: "No Content" },
      "401": {
        description: "未认证",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
      "404": {
        description: "资源不存在",
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
    });
    expect(operation.callbacks).toEqual({
      onRemoved: {
        "{$request.body#/callbackUrl}": {
          post: {
            operationId: "removeItem.onRemoved",
            summary: "通知回调",
            requestBody: {
              required: true,
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/ItemEvent" } },
              },
            },
            responses: {
              "204": { description: "No Content" },
              "500": {
                description: "内部错误",
                content: {
                  "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
                },
              },
            },
          },
        },
      },
    });
  });

  test("顶层 webhooks：webhook 名 → 方法小写 → operation-like", () => {
    const doc = openApiDocumentOf([DemoContract]);
    expect(doc.webhooks).toEqual({
      itemChanged: {
        post: {
          operationId: "itemChanged",
          summary: "条目变更",
          description: "条目变了就通知调用方",
          requestBody: {
            required: true,
            content: { "application/json": { schema: { $ref: "#/components/schemas/ItemEvent" } } },
          },
          responses: {
            "204": { description: "No Content" },
            "500": {
              description: "内部错误",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
              },
            },
          },
        },
      },
    });
  });

  test("components.schemas：恒有两份静态 schema，命名 zod schema 提升到根", () => {
    const doc = openApiDocumentOf([DemoContract]);
    expect(Object.keys(doc.components.schemas).sort()).toEqual([
      "ErrorResponse",
      "Item",
      "ItemEvent",
      "ItemId",
      "ItemInput",
      "StatusErrorDescriptor",
    ]);
    expect(schemaOf(doc, "ErrorResponse")).toEqual({
      type: "object",
      properties: {
        code: { type: "number" },
        msg: { type: "string" },
        errors: {
          type: "array",
          items: { $ref: "#/components/schemas/StatusErrorDescriptor" },
        },
      },
      required: ["code", "msg", "errors"],
      additionalProperties: false,
    });
    const descriptor = schemaOf(doc, "StatusErrorDescriptor");
    expect(descriptor["required"]).toEqual(["code", "message"]);
    expect(schemaOf(doc, "ItemId")).toEqual({ type: "string", minLength: 1 });
    const item = schemaOf(doc, "Item");
    expect(item["required"]).toEqual(["id", "title"]);
    expect(item["additionalProperties"]).toBe(false);
    expect(item["properties"]).toEqual({
      id: { $ref: "#/components/schemas/ItemId" },
      title: { type: "string" },
      tags: { type: "array", items: { type: "string" } },
    });
  });

  test("文档里每个 $ref 都能从根解析", () => {
    const doc = openApiDocumentOf([DemoContract]);
    const refs = refsOf(doc);
    expect(refs.length).toBeGreaterThan(0);
    const unresolved = refs.filter((ref) => resolvePointer(doc, ref) === undefined);
    expect(unresolved).toEqual([]);
    // 引用一律落在 components.schemas 里（没有任何指向 $defs 的漏网之鱼）。
    expect(refs.filter((ref) => !ref.startsWith("#/components/schemas/"))).toEqual([]);
  });

  test("重复的 method + path 且 operationId 不同：导出抛错，不静默覆盖", () => {
    expect(() => openApiDocumentOf([DemoContract, DuplicateContract])).toThrow(/被声明了两次/);
  });

  test("同名 schema 内容不同：导出抛错", () => {
    expect(() => openApiDocumentOf([ClashContract, ClashDiffContract])).toThrow(
      /内容不同的 schema 都叫 "Clash"/,
    );
  });

  test("同名 schema 内容相同：只留一份", () => {
    const doc = openApiDocumentOf([ClashContract]);
    expect(Object.keys(doc.components.schemas).sort()).toEqual([
      "Clash",
      "ErrorResponse",
      "StatusErrorDescriptor",
    ]);
  });

  test("选项：basePath / info / servers 覆盖契约上的声明", () => {
    const doc = openApiDocumentOf([DemoContract], {
      basePath: "/v2/api",
      info: { title: "覆盖标题", version: "9.9.9" },
      servers: [{ url: "https://example.com" }],
    });
    expect(Object.keys(doc.paths).every((path) => path.startsWith("/v2/api/demo/v1/"))).toBe(true);
    expect(doc.info.title).toBe("覆盖标题");
    expect(doc.info.version).toBe("9.9.9");
    expect(doc.servers).toEqual([{ url: "https://example.com" }]);
  });

  test("不是 @ApiGroup 的类：导出抛错", () => {
    class Plain {}
    expect(() => openApiDocumentOf([Plain])).toThrow(/没有 @ApiGroup 声明/);
  });
});
