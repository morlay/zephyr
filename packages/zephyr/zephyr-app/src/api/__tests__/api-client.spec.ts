/**
 * 浏览器 apiClient：用假 fetch 钉住「URL 拼接 / 参数序列化 / 请求体 / 响应解码 / 非 2xx / SSE / 本地拒绝」七件事。
 *
 * 判据只看 wire 上发生了什么（`recorder.calls`）与返回的 `ApiResult`；契约实现本身不参与（每个方法都直接抛）。
 */
import { propertyOf } from "@morlay/zephyr-app/contract";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { z } from "zod";
import { ApiGroup, ApiRoute, type CallbackSendersOf } from "../api-annotation.ts";
import { apiClient, ResponseError } from "../client.ts";
import { Content } from "../content.ts";
import { Param } from "../param.ts";
import { resultKindOf, type ApiResult } from "../result.ts";
import { statusErrors } from "../status-error.ts";

const Item = z.object({ id: z.string(), title: z.string() });
const ItemInput = z.object({ title: z.string(), tags: z.array(z.string()).optional() });
const ItemEvent = z.object({ id: z.string(), title: z.string() });

/** 零参数 / 无 callbacks 的占位类型（装饰器的签名守卫按结构比对，占位必须解析成 `{}`）。 */
// oxlint-disable-next-line typescript/no-generated-empty-object-type -- 零参数的契约方法签名就是 `{}`
type NoParams = Record<never, never>;
// oxlint-disable-next-line typescript/no-generated-empty-object-type -- 没有 callbacks 的 operation，第二参就是 `CallbackSendersOf<{}>` = `{}`
type NoCallbacks = CallbackSendersOf<NoParams>;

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

interface IdParams {
  id: string;
}

interface NoteParams {
  body: string;
}

interface BlobParams {
  body: Uint8Array;
}

/** 契约实现不参与用例：真被调到就立刻抛。 */
function notCalled(params: unknown, callbacks: unknown): never {
  throw new Error("用例不调用契约实现：" + JSON.stringify({ params, callbacks }));
}

@ApiGroup("demo", "v1")
class DemoContract {
  @ApiRoute({
    method: "GET",
    path: "/items/{id}",
    input: {
      id: Param.Path(z.string()),
      verbose: Param.Query.Optional(z.boolean()),
      tags: Param.Query.Optional(z.array(z.string())),
      filter: Param.Query.Optional(
        z.object({ owner: z.string(), state: z.enum(["open", "closed"]) }),
      ),
      trace: Param.Header.Optional(z.string(), { name: "x-trace" }),
      session: Param.Cookie.Optional(z.string()),
    },
    output: Content.Json(Item),
    errors: [statusErrors.NotFound],
  })
  async readItem(
    params: ReadParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<z.output<typeof Item>>> {
    return notCalled(params, callbacks);
  }

  @ApiRoute({
    method: "POST",
    path: "/items",
    input: { body: Content.Json(ItemInput) },
    output: { content: Content.Json(Item), status: 201 },
    errors: [statusErrors.BadRequest],
  })
  async createItem(
    params: CreateParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<z.output<typeof Item>>> {
    return notCalled(params, callbacks);
  }

  @ApiRoute({
    method: "DELETE",
    path: "/items/{id}",
    input: { id: Param.Path(z.string()) },
    output: Content.Empty(),
    errors: [statusErrors.NotFound],
  })
  async removeItem(params: IdParams, callbacks: NoCallbacks): Promise<ApiResult<void>> {
    return notCalled(params, callbacks);
  }

  @ApiRoute({
    method: "POST",
    path: "/notes",
    input: { body: Content.Text() },
    output: Content.Text(),
  })
  async uploadNote(params: NoteParams, callbacks: NoCallbacks): Promise<ApiResult<string>> {
    return notCalled(params, callbacks);
  }

  @ApiRoute({
    method: "PUT",
    path: "/blobs",
    input: { body: Content.Bytes("application/octet-stream") },
    output: Content.Empty(),
  })
  async uploadRaw(params: BlobParams, callbacks: NoCallbacks): Promise<ApiResult<void>> {
    return notCalled(params, callbacks);
  }

  @ApiRoute({
    method: "GET",
    path: "/items/{id}/raw",
    input: { id: Param.Path(z.string()) },
    output: Content.Bytes("application/octet-stream"),
  })
  async downloadRaw(params: IdParams, callbacks: NoCallbacks): Promise<ApiResult<Uint8Array>> {
    return notCalled(params, callbacks);
  }

  @ApiRoute({
    method: "GET",
    path: "/notice",
    output: Content.Text(),
  })
  async getNotice(params: NoParams, callbacks: NoCallbacks): Promise<ApiResult<string>> {
    return notCalled(params, callbacks);
  }

  @ApiRoute({
    method: "GET",
    path: "/items/events",
    output: Content.Sse(ItemEvent),
  })
  async watchItems(
    params: NoParams,
    callbacks: NoCallbacks,
  ): Promise<ApiResult<AsyncIterable<z.output<typeof ItemEvent>>>> {
    return notCalled(params, callbacks);
  }
}

const BASE_URL = "http://127.0.0.1:7331";

/** 一次真的发出去了的请求（假 fetch 记下来的那一份）。 */
interface RecordedCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
}

/** 假 fetch：记下每次调用，响应由 `respond` 给。 */
function recorderOf(respond: (call: RecordedCall) => Response): {
  readonly fetch: typeof globalThis.fetch;
  readonly calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const doFetch: typeof globalThis.fetch = (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const request = init ?? {};
    const call: RecordedCall = {
      url,
      method: request.method ?? "GET",
      headers: new Headers(request.headers),
      body: request.body,
    };
    calls.push(call);
    return Promise.resolve(respond(call));
  };
  return { fetch: doFetch, calls };
}

/** 只发了一次请求的那一条（不是一次就抛，别让断言在空数组上静默通过）。 */
function soleCall(calls: readonly RecordedCall[]): RecordedCall {
  const call = calls[0];
  if (call === undefined || calls.length !== 1)
    throw new Error("期望恰好一次 fetch，实际 " + calls.length + " 次");
  return call;
}

/** 把一个 JSON 体包成响应。 */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** 把若干段 SSE 文本包成响应。 */
function sseResponse(chunks: readonly string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

/** 绕过调用面的类型，直接喂参数给 client 的方法（「调用方写错」那几条用例要用）。 */
async function callLoosely(client: object, operationId: string, params: unknown): Promise<unknown> {
  const method = propertyOf(client, operationId);
  if (typeof method !== "function") throw new Error("client 上没有方法 " + operationId);
  const pending: unknown = Reflect.apply(method, client, [params]);
  return await pending;
}

describe("apiClient", () => {
  test("调用面的键 = operationId；URL = baseURL + /api/{group}/{version} + 路径（path 参数做 URL 编码）", async () => {
    const recorder = recorderOf(() => jsonResponse({ id: "a b/c", title: "标题" }));
    const client = apiClient(DemoContract, { baseURL: BASE_URL + "/", fetch: recorder.fetch });
    expect(Object.keys(client).sort()).toEqual([
      "createItem",
      "downloadRaw",
      "getNotice",
      "readItem",
      "removeItem",
      "uploadNote",
      "uploadRaw",
      "watchItems",
    ]);
    const result = await client.readItem({ id: "a b/c" });
    expect(soleCall(recorder.calls).url).toBe(BASE_URL + "/api/demo/v1/items/a%20b%2Fc");
    expect(result.body).toEqual({ id: "a b/c", title: "标题" });
    expect(result.status).toBe(200);
    expect(resultKindOf(result)).toBe("value");
  });

  test("basePath 选项换掉缺省的 /api", async () => {
    const recorder = recorderOf(() => jsonResponse({ id: "1", title: "t" }));
    const client = apiClient(DemoContract, {
      baseURL: BASE_URL,
      basePath: "/v2/api",
      fetch: recorder.fetch,
    });
    await client.readItem({ id: "1" });
    expect(soleCall(recorder.calls).url).toBe(BASE_URL + "/v2/api/demo/v1/items/1");
  });

  test("query 序列化：数组重复 key、对象走 deepObject、没给的可选参数不出现", async () => {
    const recorder = recorderOf(() => jsonResponse({ id: "1", title: "t" }));
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    await client.readItem({
      id: "1",
      verbose: true,
      tags: ["红", "蓝"],
      filter: { owner: "amy", state: "open" },
    });
    const url = new URL(soleCall(recorder.calls).url);
    expect(url.pathname).toBe("/api/demo/v1/items/1");
    expect(url.searchParams.get("verbose")).toBe("true");
    expect(url.searchParams.getAll("tags")).toEqual(["红", "蓝"]);
    expect(url.searchParams.get("filter[owner]")).toBe("amy");
    expect(url.searchParams.get("filter[state]")).toBe("open");
    expect(url.searchParams.has("trace")).toBe(false);
    expect(url.searchParams.has("session")).toBe(false);
  });

  test("header 参数写到请求头；客户端默认头与单次调用头都带上", async () => {
    const recorder = recorderOf(() => jsonResponse({ id: "1", title: "t" }));
    const client = apiClient(DemoContract, {
      baseURL: BASE_URL,
      fetch: recorder.fetch,
      headers: { authorization: "Bearer t" },
    });
    await client.readItem({ id: "1", trace: "t-1" }, { headers: { "x-call": "1" } });
    const call = soleCall(recorder.calls);
    expect(call.headers.get("x-trace")).toBe("t-1");
    expect(call.headers.get("authorization")).toBe("Bearer t");
    expect(call.headers.get("x-call")).toBe("1");
    expect(call.method).toBe("GET");
    expect(call.body).toBeUndefined();
  });

  test("JSON 请求体：POST + content-type + 201 的解码", async () => {
    const recorder = recorderOf(() => jsonResponse({ id: "i-1", title: "标题" }, 201));
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    const result = await client.createItem({ body: { title: "标题" } });
    const call = soleCall(recorder.calls);
    expect(call.method).toBe("POST");
    expect(call.headers.get("content-type")).toBe("application/json");
    expect(call.body).toBe('{"title":"标题"}');
    expect(result.status).toBe(201);
    expect(result.body).toEqual({ id: "i-1", title: "标题" });
  });

  test("text 请求体与 text 响应", async () => {
    const recorder = recorderOf(
      () => new Response("提示文本", { status: 200, headers: { "content-type": "text/plain" } }),
    );
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    const result = await client.uploadNote({ body: "文本内容" });
    const call = soleCall(recorder.calls);
    expect(call.method).toBe("POST");
    expect(call.headers.get("content-type")).toBe("text/plain");
    expect(call.body).toBe("文本内容");
    expect(result.body).toBe("提示文本");
  });

  test("bytes 请求体与 bytes 响应（Uint8Array 进出）", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const recorder = recorderOf(
      () =>
        new Response(bytes, {
          status: 200,
          headers: { "content-type": "application/octet-stream" },
        }),
    );
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    await client.uploadRaw({ body: bytes });
    const call = soleCall(recorder.calls);
    expect(call.method).toBe("PUT");
    expect(call.headers.get("content-type")).toBe("application/octet-stream");
    expect(call.body).toEqual(bytes);
    const raw = await client.downloadRaw({ id: "1" });
    expect(raw.body).toEqual(new Uint8Array([1, 2, 3]));
  });

  test("empty 响应：body 是 undefined，且包成 noContent", async () => {
    const recorder = recorderOf(() => new Response(null, { status: 204 }));
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    const result = await client.removeItem({ id: "1" });
    const call = soleCall(recorder.calls);
    expect(call.method).toBe("DELETE");
    expect(result.body).toBeUndefined();
    expect(result.status).toBe(204);
    expect(resultKindOf(result)).toBe("empty");
  });

  test("SSE 响应：body 是帧的 AsyncIterable（忽略注释帧与 [DONE]）", async () => {
    const recorder = recorderOf(() =>
      sseResponse([
        'data: {"id":"1","title":"一"}\n\n',
        ": ping\n\n",
        'data: {"id":"2","title":"二"}\n\ndata: [DONE]\n\n',
      ]),
    );
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    const result = await client.watchItems({});
    const frames: unknown[] = [];
    for await (const frame of result.body) frames.push(frame);
    expect(frames).toEqual([
      { id: "1", title: "一" },
      { id: "2", title: "二" },
    ]);
    expect(resultKindOf(result)).toBe("stream");
    expect(soleCall(recorder.calls).url).toBe(BASE_URL + "/api/demo/v1/items/events");
  });

  test("非 2xx：抛 ResponseError，带状态码 / 响应头 / 统一错误体 / errors", async () => {
    const errorBody = {
      code: 404,
      msg: "条目不存在",
      errors: [{ code: "NOT_FOUND", message: "条目不存在" }],
    };
    const recorder = recorderOf(
      () =>
        new Response(JSON.stringify(errorBody), {
          status: 404,
          statusText: "Not Found",
          headers: { "content-type": "application/json", "x-request-id": "req-1" },
        }),
    );
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    let caught: unknown;
    try {
      await client.readItem({ id: "1" });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ResponseError);
    if (!(caught instanceof ResponseError)) throw new Error("没有抛 ResponseError");
    expect(caught.status).toBe(404);
    expect(caught.code).toBe(404);
    expect(caught.message).toBe("条目不存在");
    expect(caught.headers["x-request-id"]).toBe("req-1");
    expect(caught.body).toEqual(errorBody);
    expect(caught.errors).toEqual(errorBody.errors);
  });

  test("非 2xx 且响应体不是统一错误体：body 为 undefined，message 退回 statusText", async () => {
    const recorder = recorderOf(
      () =>
        new Response("boom", {
          status: 500,
          statusText: "Internal Server Error",
          headers: { "content-type": "text/plain" },
        }),
    );
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    let caught: unknown;
    try {
      await client.readItem({ id: "1" });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ResponseError);
    if (!(caught instanceof ResponseError)) throw new Error("没有抛 ResponseError");
    expect(caught.status).toBe(500);
    expect(caught.body).toBeUndefined();
    expect(caught.message).toBe("Internal Server Error");
    expect(caught.errors).toEqual([]);
  });

  test("缺必填的 path 参数：本地抛错，一个请求都不发", async () => {
    const recorder = recorderOf(() => jsonResponse({ id: "1", title: "t" }));
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    await expect(callLoosely(client, "readItem", {})).rejects.toThrow(/缺少必填的路径参数.*"id"/);
    expect(recorder.calls.length).toBe(0);
  });

  test("cookie 参数：本地抛错（浏览器不能设置 Cookie 头）", async () => {
    const recorder = recorderOf(() => jsonResponse({ id: "1", title: "t" }));
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    await expect(callLoosely(client, "readItem", { id: "1", session: "s-1" })).rejects.toThrow(
      /cookie 位置/,
    );
    expect(recorder.calls.length).toBe(0);
  });

  test("声明了请求体却没给 body：本地抛错", async () => {
    const recorder = recorderOf(() => jsonResponse({ id: "1", title: "t" }, 201));
    const client = apiClient(DemoContract, { baseURL: BASE_URL, fetch: recorder.fetch });
    await expect(callLoosely(client, "createItem", {})).rejects.toThrow(/需要请求体/);
    expect(recorder.calls.length).toBe(0);
  });

  test("调用面的类型来自契约方法签名：少必填键编译期红，返回类型是契约声明的 ApiResult", () => {
    const client = apiClient(DemoContract, {
      baseURL: BASE_URL,
      fetch: recorderOf(() => jsonResponse({})).fetch,
    });
    const typed: (params: ReadParams) => Promise<ApiResult<z.output<typeof Item>>> =
      client.readItem;
    expect(typeof typed).toBe("function");
    // 编译期判据：`id` 必填，少了就编不过。
    // @ts-expect-error -- 少了必填的 path 参数 id
    const missing = () => client.readItem({ verbose: true });
    expect(typeof missing).toBe("function");
  });

  test("不是 @ApiGroup 的类：建客户端就抛", () => {
    class Plain {}
    expect(() => apiClient(Plain, { baseURL: BASE_URL })).toThrow(/没有 @ApiGroup 声明/);
  });
});
