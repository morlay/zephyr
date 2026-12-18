// 载体的判据：路由表与装配期报错、严格解析与默认值、统一错误体、middleware 顺序与短路、405、
// SSE 逐帧与取消、openapi.json 现算，以及真实 HTTP 上经 ConnectionDefault 的分派与未命中交回上游。
import { createServer } from "node:http";
import { z } from "zod";
import { onTestFinished } from "vitest";
import { bootstrapApplication } from "@morlay/zephyr";
import {
  ApiGroup,
  ApiMiddleware,
  ApiRoute,
  ApiRouter,
  Content,
  HeaderDecl,
  Param,
  noContent,
  ok,
  readSseFrames,
  statusErrors,
  stream,
  type ApiResult,
} from "@morlay/zephyr-app/api";
import {
  configureWebStartup,
  describe,
  expect,
  provideApiGroups,
  provideConnection,
  provideWeb,
  test,
  WebServer,
} from "@morlay/zephyr-app/testing";

const EchoSchema = z.object({ echo: z.string() });
type Echo = z.output<typeof EchoSchema>;

const FrameSchema = z.object({ seq: z.number().int(), text: z.string() });
type Frame = z.output<typeof FrameSchema>;

const FailureSchema = z.object({
  code: z.number(),
  msg: z.string(),
  errors: z.array(
    z.object({
      code: z.string(),
      message: z.string(),
      description: z.string().optional(),
      location: z.string().optional(),
      pointer: z.string().optional(),
    }),
  ),
});
type FailureBody = z.output<typeof FailureSchema>;

const StrictBodySchema = z.object({
  text: z.string().min(1),
  i: z.number().int(),
  flag: z.boolean(),
  count: z.number().int().default(3),
});
type StrictBody = z.output<typeof StrictBodySchema>;

const CallbackBodySchema = z.object({ callbackUrl: z.string() });
const DoneSchema = z.object({ ok: z.boolean() });

// —— 契约 ——

@ApiGroup("demo", "v1", { summary: "演示组" })
abstract class ItemsContract {
  @ApiRoute({
    method: "GET",
    path: "/items/{id}",
    summary: "读一条",
    input: {
      id: Param.Path(z.string()),
      limit: Param.Query.Optional(z.number().int().default(20)),
      flag: Param.Query.Optional(z.boolean()),
      tags: Param.Query.Optional(z.array(z.string())),
      filter: Param.Query.Optional(z.object({ owner: z.string(), state: z.string() })),
      token: Param.Header.Optional(z.string()),
      session: Param.Cookie.Optional(z.string()),
    },
    output: Content.Json(EchoSchema),
  })
  read(_params: {
    id: string;
    limit?: number;
    flag?: boolean;
    tags?: string[];
    filter?: { owner: string; state: string };
    token?: string;
    session?: string;
  }): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "{}" }));
  }
}

@ApiGroup("demo", "v1")
abstract class StrictContract {
  @ApiRoute({
    method: "POST",
    path: "/strict/{id}",
    input: {
      id: Param.Path(z.string()),
      n: Param.Query.Optional(z.number().int().default(7)),
      flag: Param.Query.Optional(z.boolean()),
      body: Content.Json(StrictBodySchema),
    },
    output: Content.Json(EchoSchema),
  })
  send(_params: {
    id: string;
    n?: number;
    flag?: boolean;
    body: StrictBody;
  }): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "{}" }));
  }
}

@ApiGroup("demo", "v1")
abstract class RequiredContract {
  @ApiRoute({
    method: "POST",
    path: "/required",
    input: {
      token: Param.Header(z.string()),
      body: Content.Json(z.object({ title: z.string() })),
    },
    output: Content.Json(EchoSchema),
  })
  submit(_params: { token: string; body: { title: string } }): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "{}" }));
  }
}

@ApiGroup("demo", "v1")
abstract class EventsContract {
  @ApiRoute({
    method: "GET",
    path: "/events/{id}",
    summary: "事件流",
    input: { id: Param.Path(z.string()), after: Param.Query.Optional(z.number().int()) },
    output: Content.Sse(FrameSchema, "事件流（SSE）"),
  })
  follow(_params: { id: string; after?: number }): Promise<ApiResult<AsyncIterable<Frame>>> {
    return Promise.resolve(stream(emptyFrames()));
  }
}

@ApiGroup("demo", "v1")
abstract class OutputContract {
  @ApiRoute({ method: "GET", path: "/json", input: {}, output: Content.Json(EchoSchema) })
  json(_params: {}): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "json" }));
  }

  @ApiRoute({ method: "GET", path: "/text", input: {}, output: Content.Text("纯文本") })
  text(_params: {}): Promise<ApiResult<string>> {
    return Promise.resolve(ok("hello"));
  }

  @ApiRoute({
    method: "GET",
    path: "/bytes",
    input: {},
    output: Content.Bytes("application/octet-stream"),
  })
  bytes(_params: {}): Promise<ApiResult<Uint8Array>> {
    return Promise.resolve(ok(new Uint8Array([1, 2, 3])));
  }

  @ApiRoute({ method: "DELETE", path: "/gone", input: {}, output: Content.Empty() })
  gone(_params: {}): Promise<ApiResult<void>> {
    return Promise.resolve(noContent());
  }

  @ApiRoute({
    method: "POST",
    path: "/created",
    input: {},
    output: {
      content: Content.Json(z.object({ id: z.string() }), "已创建"),
      status: 201,
      headers: { location: HeaderDecl(z.string(), { description: "新资源位置" }) },
    },
  })
  created(_params: {}): Promise<ApiResult<{ id: string }>> {
    return Promise.resolve(ok({ id: "s-1" }, { status: 201 }));
  }
}

@ApiGroup("demo", "v1")
abstract class HookContract {
  @ApiRoute({
    method: "POST",
    path: "/hooks",
    input: { body: Content.Json(CallbackBodySchema) },
    output: Content.Json(EchoSchema),
    callbacks: {
      onDone: {
        expression: "{$request.body#/callbackUrl}",
        method: "POST",
        body: Content.Json(DoneSchema),
      },
    },
  })
  fire(
    params: { body: { callbackUrl: string } },
    callbacks: { readonly onDone: (body: { ok: boolean }) => Promise<unknown> },
  ): Promise<ApiResult<Echo>> {
    return Promise.resolve(
      ok({ echo: params.body.callbackUrl + String(callbacks.onDone !== undefined) }),
    );
  }
}

@ApiGroup("demo", "v1")
abstract class AnotherReadContract {
  @ApiRoute({ method: "GET", path: "/other", input: {}, output: Content.Json(EchoSchema) })
  read(_params: {}): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "other" }));
  }
}

@ApiGroup("reserved", "v1")
abstract class ReservedContract {
  @ApiRoute({ method: "GET", path: "/openapi.json", input: {}, output: Content.Json(EchoSchema) })
  read(_params: {}): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "x" }));
  }
}

// —— middleware ——

const order: string[] = [];

@ApiMiddleware({})
class FirstMiddleware implements ApiMiddleware {
  async handle(): Promise<Response | undefined> {
    order.push("first");
    return undefined;
  }
}

@ApiMiddleware({})
class SecondMiddleware implements ApiMiddleware {
  async handle(): Promise<Response | undefined> {
    order.push("second");
    return undefined;
  }
}

@ApiMiddleware({
  input: { authorization: Param.Header(z.string(), { description: "Bearer <token>" }) },
})
class AuthMiddleware implements ApiMiddleware {
  async handle(request: Request): Promise<Response | undefined> {
    if (request.headers.get("authorization") === null) {
      return Response.json({ code: 401, msg: "unauthorized", errors: [] }, { status: 401 });
    }
    return undefined;
  }
}

@ApiGroup("ordered", "v1", { middleware: [FirstMiddleware, SecondMiddleware] })
abstract class OrderedContract {
  @ApiRoute({ method: "GET", path: "/ordered", input: {}, output: Content.Json(EchoSchema) })
  read(_params: {}): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "done" }));
  }
}

@ApiGroup("guarded", "v1", { middleware: [AuthMiddleware] })
abstract class GuardedContract {
  @ApiRoute({ method: "GET", path: "/guarded", input: {}, output: Content.Json(EchoSchema) })
  read(_params: {}): Promise<ApiResult<Echo>> {
    return Promise.resolve(ok({ echo: "guarded" }));
  }
}

// —— 支撑 ——

function emptyFrames(): AsyncIterable<Frame> {
  return {
    [Symbol.asyncIterator]: () => ({
      next: () => Promise.resolve<IteratorResult<Frame>>({ done: true, value: undefined }),
    }),
  };
}

async function bootRouter(): Promise<ApiRouter> {
  const app = await bootstrapApplication({ providers: [...provideApiGroups()], timeoutMs: 5_000 });
  onTestFinished(() => app.dispose().catch(() => {}));
  return app.get(ApiRouter);
}

async function bootHttp(): Promise<{
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly origin: string;
}> {
  const app = await bootstrapApplication({
    providers: [
      ...provideWeb(configureWebStartup({ port: 0 })),
      ...provideConnection(),
      ...provideApiGroups(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return { app, origin: "http://127.0.0.1:" + String(app.get(WebServer).port) };
}

function requestOf(path: string, init?: RequestInit): Request {
  return new Request("http://local" + path, init);
}

function responseOf(response: Response | undefined): Response {
  if (response === undefined) throw new Error("请求没有命中任何已挂载路由");
  return response;
}

async function jsonOf(response: Response): Promise<unknown> {
  const raw: unknown = await response.json();
  return raw;
}

async function failureOf(response: Response): Promise<FailureBody> {
  return FailureSchema.parse(await jsonOf(response));
}

async function echoOf(response: Response): Promise<Echo> {
  return EchoSchema.parse(await jsonOf(response));
}

function bodyOf(response: Response): ReadableStream<Uint8Array> {
  const body = response.body;
  if (body === null) throw new Error("响应没有 body");
  return body;
}

async function collectFrames(frames: AsyncIterable<Frame>): Promise<Frame[]> {
  const collected: Frame[] = [];
  for await (const frame of frames) collected.push(frame);
  return collected;
}

function itemsProvider(): object {
  return { read: (params: unknown) => Promise.resolve(ok({ echo: JSON.stringify(params) })) };
}

function strictProvider(): object {
  return { send: (params: unknown) => Promise.resolve(ok({ echo: JSON.stringify(params) })) };
}

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("路由表与装配", () => {
  test("attach 后路由按挂载顺序列出，路径含 /api 前缀", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, itemsProvider());
    expect(router.routes().map((route) => route.method + " " + route.path)).toEqual([
      "GET /api/demo/v1/items/{id}",
    ]);
  });

  test("重复 method + path 立即抛，且不占路由", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, itemsProvider());
    expect(() => router.attach(ItemsContract, itemsProvider())).toThrow(/已被/);
    expect(router.routes()).toHaveLength(1);
  });

  test("同组 operationId 重复立即抛，且不占路由", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, itemsProvider());
    expect(() => router.attach(AnotherReadContract, {})).toThrow(
      /operationId "read" 在组 "demo\/v1" 内重复/,
    );
    expect(router.routes().map((route) => route.path)).toEqual(["/api/demo/v1/items/{id}"]);
  });

  test("保留路径 /openapi.json 不能被业务路由占用", async () => {
    const router = await bootRouter();
    expect(() => router.attach(ReservedContract, {})).toThrow(/保留路径/);
    expect(router.routes()).toEqual([]);
  });

  test("声明了 middleware 但没给实例时抛错且不占路由，补上实例重试即成功", async () => {
    const router = await bootRouter();
    const provider = { read: () => Promise.resolve(ok({ echo: "ok" })) };
    expect(() => router.attach(GuardedContract, provider)).toThrow(
      /声明了 middleware "AuthMiddleware"/,
    );
    expect(router.routes()).toEqual([]);
    router.attach(GuardedContract, provider, [new AuthMiddleware()]);
    expect(router.routes().map((route) => route.path)).toEqual(["/api/guarded/v1/guarded"]);
  });

  test("注销函数摘掉路由与 openapi-group，之后可重新挂载", async () => {
    const router = await bootRouter();
    const detach = router.attach(ItemsContract, itemsProvider());
    expect(router.openApiOf("demo", "v1")).toBeDefined();
    detach();
    detach();
    expect(router.routes()).toEqual([]);
    expect(router.openApiOf("demo", "v1")).toBeUndefined();
    expect(await router.handle(requestOf("/api/demo/v1/items/i-1"))).toBeUndefined();
    router.attach(ItemsContract, itemsProvider());
    expect(router.routes()).toHaveLength(1);
  });

  test("未命中的路径与未注册组的 openapi.json 返回 undefined", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, itemsProvider());
    expect(await router.handle(requestOf("/api/other/v1/items/i-1"))).toBeUndefined();
    expect(await router.handle(requestOf("/api/ghost/v1/openapi.json"))).toBeUndefined();
    expect(await router.handle(requestOf("/elsewhere"))).toBeUndefined();
  });
});

describe("输入解析", () => {
  test("path / query / header / cookie 按声明解析，缺值补 schema 默认值", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, itemsProvider());

    const bare = responseOf(await router.handle(requestOf("/api/demo/v1/items/i-1")));
    expect(bare.status).toBe(200);
    const bareParams: unknown = JSON.parse((await echoOf(bare)).echo);
    expect(bareParams).toEqual({ id: "i-1", limit: 20 });

    const full = responseOf(
      await router.handle(
        requestOf(
          "/api/demo/v1/items/i-1?limit=5&flag=false&tags=a&tags=b&filter[owner]=u1&filter[state]=open",
          { headers: { token: "t-1", cookie: "session=c-1" } },
        ),
      ),
    );
    const fullParams: unknown = JSON.parse((await echoOf(full)).echo);
    expect(fullParams).toEqual({
      id: "i-1",
      limit: 5,
      flag: false,
      tags: ["a", "b"],
      filter: { owner: "u1", state: "open" },
      token: "t-1",
      session: "c-1",
    });
  });

  test("严格解析：整数 / 布尔不合口径都给 400，错误体带 location 与 pointer", async () => {
    const router = await bootRouter();
    router.attach(StrictContract, strictProvider());
    const cases: readonly (readonly [string, string])[] = [
      ["?n=1.5", "/n"],
      ["?n=", "/n"],
      ["?flag=TRUE", "/flag"],
    ];
    for (const [query, pointer] of cases) {
      const response = responseOf(
        await router.handle(
          requestOf("/api/demo/v1/strict/s-1" + query, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text: "hi", i: 1, flag: true }),
          }),
        ),
      );
      expect(response.status, query).toBe(400);
      const body = await failureOf(response);
      expect(body.code).toBe(400);
      expect(body.errors[0]).toMatchObject({ code: "VALIDATION_FAILED" });
      expect(body.errors[1]).toMatchObject({
        code: "INVALID_PARAMETER",
        location: "query",
        pointer,
      });
    }
  });

  test("body 缺字段 / 类型不符 / 非 JSON 都给 400，pointer 指到字段；默认值被补上", async () => {
    const router = await bootRouter();
    router.attach(StrictContract, strictProvider());
    const send = (payload: string): Promise<Response | undefined> =>
      router.handle(
        requestOf("/api/demo/v1/strict/s-1?n=5&flag=false", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: payload,
        }),
      );

    const accepted = responseOf(await send(JSON.stringify({ text: "hi", i: 1, flag: true })));
    expect(accepted.status).toBe(200);
    const acceptedParams: unknown = JSON.parse((await echoOf(accepted)).echo);
    expect(acceptedParams).toEqual({
      id: "s-1",
      n: 5,
      flag: false,
      body: { text: "hi", i: 1, flag: true, count: 3 },
    });

    const missing = responseOf(await send(JSON.stringify({ i: 1, flag: true })));
    expect(missing.status).toBe(400);
    expect((await failureOf(missing)).errors).toContainEqual(
      expect.objectContaining({ code: "INVALID_BODY", location: "body", pointer: "/text" }),
    );

    const wrongType = responseOf(await send(JSON.stringify({ text: "hi", i: "x", flag: true })));
    expect(wrongType.status).toBe(400);
    expect((await failureOf(wrongType)).errors).toContainEqual(
      expect.objectContaining({ code: "INVALID_BODY", location: "body", pointer: "/i" }),
    );

    const notJson = responseOf(await send("{not json"));
    expect(notJson.status).toBe(400);
    expect((await failureOf(notJson)).errors).toContainEqual(
      expect.objectContaining({ code: "INVALID_JSON", location: "body" }),
    );
  });

  test("缺必填 header 与缺请求体都给 MISSING_PARAMETER", async () => {
    const router = await bootRouter();
    router.attach(RequiredContract, { submit: () => Promise.resolve(ok({ echo: "{}" })) });
    const noToken = responseOf(
      await router.handle(
        requestOf("/api/demo/v1/required", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: "t" }),
        }),
      ),
    );
    expect(noToken.status).toBe(400);
    expect((await failureOf(noToken)).errors).toContainEqual(
      expect.objectContaining({ code: "MISSING_PARAMETER", location: "header", pointer: "/token" }),
    );

    const noBody = responseOf(
      await router.handle(
        requestOf("/api/demo/v1/required", { method: "POST", headers: { token: "t-1" } }),
      ),
    );
    expect(noBody.status).toBe(400);
    expect((await failureOf(noBody)).errors).toContainEqual(
      expect.objectContaining({ code: "MISSING_PARAMETER", location: "body" }),
    );
  });
});

describe("middleware", () => {
  test("按声明顺序执行（与实例数组顺序无关），undefined 放行", async () => {
    order.length = 0;
    const router = await bootRouter();
    router.attach(
      OrderedContract,
      {
        read: () => {
          order.push("handler");
          return Promise.resolve(ok({ echo: "done" }));
        },
      },
      [new SecondMiddleware(), new FirstMiddleware()],
    );
    const response = responseOf(await router.handle(requestOf("/api/ordered/v1/ordered")));
    expect(await echoOf(response)).toEqual({ echo: "done" });
    expect(order).toEqual(["first", "second", "handler"]);
  });

  test("返回 Response 时短路，handler 不再执行", async () => {
    const calls: string[] = [];
    const router = await bootRouter();
    router.attach(
      GuardedContract,
      {
        read: () => {
          calls.push("handler");
          return Promise.resolve(ok({ echo: "ok" }));
        },
      },
      [new AuthMiddleware()],
    );

    const shorted = responseOf(await router.handle(requestOf("/api/guarded/v1/guarded")));
    expect(shorted.status).toBe(401);
    expect(calls).toEqual([]);

    const passed = responseOf(
      await router.handle(
        requestOf("/api/guarded/v1/guarded", { headers: { authorization: "Bearer t" } }),
      ),
    );
    expect(await echoOf(passed)).toEqual({ echo: "ok" });
    expect(calls).toEqual(["handler"]);
  });
});

describe("方法不符与 openapi.json", () => {
  test("路径命中但方法不符 → 405 带 Allow", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, itemsProvider());
    const response = responseOf(
      await router.handle(requestOf("/api/demo/v1/items/i-1", { method: "DELETE" })),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
    const body = await failureOf(response);
    expect(body.errors[0]).toMatchObject({ code: "METHOD_NOT_ALLOWED" });
  });

  test("已注册组的 openapi.json 现算返回文档，未注册组返回 undefined", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, itemsProvider());
    const doc = router.openApiOf("demo", "v1");
    expect(doc).toBeDefined();
    expect(Object.keys(doc?.paths ?? {})).toEqual(["/api/demo/v1/items/{id}"]);
    expect(router.openApiOf("nope", "v1")).toBeUndefined();

    const response = responseOf(await router.handle(requestOf("/api/demo/v1/openapi.json")));
    expect(response.status).toBe(200);
    const document = z
      .object({ openapi: z.string().startsWith("3.1"), paths: z.record(z.string(), z.unknown()) })
      .parse(await jsonOf(response));
    expect(Object.keys(document.paths)).toContain("/api/demo/v1/items/{id}");
    expect(await router.handle(requestOf("/api/ghost/v1/openapi.json"))).toBeUndefined();
  });

  test("openapi.json 只接 GET", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, itemsProvider());
    const response = responseOf(
      await router.handle(requestOf("/api/demo/v1/openapi.json", { method: "POST" })),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
  });
});

describe("响应编码与业务错误", () => {
  test("json / text / bytes / empty / 状态码与响应头各按形态编码", async () => {
    const router = await bootRouter();
    router.attach(OutputContract, {
      json: () => Promise.resolve(ok({ echo: "json" })),
      text: () => Promise.resolve(ok("hello")),
      bytes: () => Promise.resolve(ok(new Uint8Array([1, 2, 3]))),
      gone: () => Promise.resolve(noContent()),
      created: () =>
        Promise.resolve(ok({ id: "s-1" }, { status: 201, headers: { location: "/sessions/s-1" } })),
    });

    const json = responseOf(await router.handle(requestOf("/api/demo/v1/json")));
    expect(json.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await echoOf(json)).toEqual({ echo: "json" });

    const text = responseOf(await router.handle(requestOf("/api/demo/v1/text")));
    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await text.text()).toBe("hello");

    const bytes = responseOf(await router.handle(requestOf("/api/demo/v1/bytes")));
    expect(bytes.headers.get("content-type")).toBe("application/octet-stream");
    expect(new Uint8Array(await bytes.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));

    const gone = responseOf(
      await router.handle(requestOf("/api/demo/v1/gone", { method: "DELETE" })),
    );
    expect(gone.status).toBe(204);
    expect(await gone.text()).toBe("");

    const created = responseOf(
      await router.handle(requestOf("/api/demo/v1/created", { method: "POST" })),
    );
    expect(created.status).toBe(201);
    expect(created.headers.get("location")).toBe("/sessions/s-1");
    expect(await jsonOf(created)).toEqual({ id: "s-1" });
  });

  test("实现返回非 ApiResult / 不合 output schema / text 非 string 都给 500", async () => {
    const bareRouter = await bootRouter();
    bareRouter.attach(OutputContract, { json: () => Promise.resolve({ echo: "bare" }) });
    const bare = responseOf(await bareRouter.handle(requestOf("/api/demo/v1/json")));
    expect(bare.status).toBe(500);
    expect((await failureOf(bare)).errors[0]).toMatchObject({
      code: "INTERNAL_ERROR",
      message: expect.stringContaining("必须返回 ok(...) / stream(...) / noContent(...)"),
    });

    const brokenRouter = await bootRouter();
    brokenRouter.attach(OutputContract, { json: () => Promise.resolve(ok({ echo: 1 })) });
    const broken = responseOf(await brokenRouter.handle(requestOf("/api/demo/v1/json")));
    expect(broken.status).toBe(500);
    expect((await failureOf(broken)).errors[0]).toMatchObject({
      code: "INTERNAL_ERROR",
      message: expect.stringContaining("does not match the declared output schema"),
    });

    const textRouter = await bootRouter();
    textRouter.attach(OutputContract, { text: () => Promise.resolve(ok(123)) });
    const textBroken = responseOf(await textRouter.handle(requestOf("/api/demo/v1/text")));
    expect(textBroken.status).toBe(500);
    expect((await failureOf(textBroken)).errors[0]).toMatchObject({
      code: "INTERNAL_ERROR",
      message: expect.stringContaining("必须是 string"),
    });
  });

  test("StatusError 子类转统一错误体", async () => {
    const router = await bootRouter();
    router.attach(ItemsContract, {
      read: () => Promise.reject(new statusErrors.NotFound("会话 missing 不存在")),
    });
    const response = responseOf(await router.handle(requestOf("/api/demo/v1/items/missing")));
    expect(response.status).toBe(404);
    expect(await failureOf(response)).toEqual({
      code: 404,
      msg: "会话 missing 不存在",
      errors: [{ code: "NOT_FOUND", message: "会话 missing 不存在", description: "资源不存在" }],
    });
  });
});

describe("callbacks 第二参数", () => {
  test("按 declaration 的 expression 把出站请求打到目标 URL", async () => {
    const received: Array<{
      readonly method: string;
      readonly url: string;
      readonly body: string;
    }> = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        received.push({
          method: req.method ?? "",
          url: req.url ?? "",
          body: Buffer.concat(chunks).toString("utf8"),
        });
        res.writeHead(204);
        res.end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("测试 server 没拿到端口");
    const callbackUrl = "http://127.0.0.1:" + String(address.port) + "/done";

    const router = await bootRouter();
    router.attach(HookContract, {
      fire: async (
        params: { body: { callbackUrl: string } },
        callbacks: { readonly onDone: (body: { ok: boolean }) => Promise<unknown> },
      ) => {
        await callbacks.onDone({ ok: true });
        return ok({ echo: params.body.callbackUrl });
      },
    });
    const response = responseOf(
      await router.handle(
        requestOf("/api/demo/v1/hooks", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ callbackUrl }),
        }),
      ),
    );
    expect(response.status).toBe(200);
    expect(await echoOf(response)).toEqual({ echo: callbackUrl });
    expect(received).toEqual([
      { method: "POST", url: "/done", body: JSON.stringify({ ok: true }) },
    ]);
  });
});

describe("SSE", () => {
  test("逐帧 data 行，读出同一批帧", async () => {
    const router = await bootRouter();
    router.attach(EventsContract, {
      follow: (params: { id: string; after?: number }) => {
        const from = params.after ?? 1;
        return Promise.resolve(
          stream(
            (async function* (): AsyncGenerator<Frame> {
              yield { seq: from, text: params.id + " 开始" };
              yield { seq: from + 1, text: params.id + " 结束" };
            })(),
          ),
        );
      },
    });
    const response = responseOf(await router.handle(requestOf("/api/demo/v1/events/s-1?after=3")));
    expect(response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-cache");
    expect(await collectFrames(readSseFrames<Frame>(bodyOf(response)))).toEqual([
      { seq: 3, text: "s-1 开始" },
      { seq: 4, text: "s-1 结束" },
    ]);
  });

  test("stream 的 status 与 headers 落在同一条 SSE 响应上", async () => {
    const router = await bootRouter();
    router.attach(EventsContract, {
      follow: () =>
        Promise.resolve(
          stream(
            (async function* (): AsyncGenerator<Frame> {
              yield { seq: 1, text: "一次" };
            })(),
            { status: 202, headers: { "x-trace": "t-1" } },
          ),
        ),
    });
    const response = responseOf(await router.handle(requestOf("/api/demo/v1/events/s-1")));
    expect(response.status).toBe(202);
    expect(response.headers.get("x-trace")).toBe("t-1");
    expect(await collectFrames(readSseFrames<Frame>(bodyOf(response)))).toEqual([
      { seq: 1, text: "一次" },
    ]);
  });

  test("取消响应体时调用迭代器的 return", async () => {
    let returned = false;
    let calls = 0;
    const frames: AsyncIterable<Frame> = {
      [Symbol.asyncIterator]: () => ({
        next: () => {
          calls += 1;
          if (calls === 1) {
            return Promise.resolve({ done: false, value: { seq: 1, text: "第一帧" } });
          }
          return new Promise<IteratorResult<Frame>>(() => {});
        },
        return: () => {
          returned = true;
          return Promise.resolve({ done: true, value: undefined });
        },
      }),
    };
    const router = await bootRouter();
    router.attach(EventsContract, { follow: () => Promise.resolve(stream(frames)) });
    const response = responseOf(await router.handle(requestOf("/api/demo/v1/events/s-1")));
    const reader = bodyOf(response).getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe('data: {"seq":1,"text":"第一帧"}\n\n');
    await reader.cancel();
    expect(returned).toBe(true);
  });
});

describe("真实 HTTP：ConnectionDefault 内分派", { timeout: 30_000 }, () => {
  test("命中 api-group路由就本地结算，未命中原样交回上游；openapi.json 同准入", async () => {
    const { app, origin } = await bootHttp();
    const router = app.get(ApiRouter);
    router.attach(ItemsContract, itemsProvider());
    router.attach(StrictContract, strictProvider());

    const items = await fetch(origin + "/api/demo/v1/items/i-1?limit=5");
    expect(items.status).toBe(200);
    expect(items.headers.get("content-type")).toBe("application/json; charset=utf-8");
    const itemsParams: unknown = JSON.parse((await echoOf(items)).echo);
    expect(itemsParams).toEqual({ id: "i-1", limit: 5 });

    const strict = await fetch(origin + "/api/demo/v1/strict/s-1", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "hi", i: 1, flag: true }),
    });
    expect(strict.status).toBe(200);
    const strictParams: unknown = JSON.parse((await echoOf(strict)).echo);
    expect(strictParams).toEqual({
      id: "s-1",
      n: 7,
      body: { text: "hi", i: 1, flag: true, count: 3 },
    });

    const openapi = await fetch(origin + "/api/demo/v1/openapi.json");
    expect(openapi.status).toBe(200);
    expect(await jsonOf(openapi)).toMatchObject({ openapi: expect.stringContaining("3.1") });

    const unregistered = await fetch(origin + "/api/ghost/v1/openapi.json");
    expect(unregistered.status).toBe(404);
    const unmatched = await fetch(origin + "/api/demo/v1/unknown");
    expect(unmatched.status).toBe(404);
    const otherVersion = await fetch(origin + "/api/demo/v2/items/i-1");
    expect(otherVersion.status).toBe(404);
  });

  test("SSE 在真实 HTTP 上逐帧写出（不缓冲整份响应）", async () => {
    const { app, origin } = await bootHttp();
    const router = app.get(ApiRouter);
    const gate = deferred();
    router.attach(EventsContract, {
      follow: () =>
        Promise.resolve(
          stream(
            (async function* (): AsyncGenerator<Frame> {
              yield { seq: 1, text: "第一帧" };
              await gate.promise;
              yield { seq: 2, text: "第二帧" };
            })(),
          ),
        ),
    });
    // 默认 `accept-encoding`（gzip）：SSE 不走压缩，逐 chunk 才能读到第一帧（见 WebServerDefault 的 COMPRESSIBLE）。
    const response = await fetch(origin + "/api/demo/v1/events/e-1");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    const frames = readSseFrames<Frame>(bodyOf(response))[Symbol.asyncIterator]();
    const first = await frames.next();
    expect(first.value).toEqual({ seq: 1, text: "第一帧" });
    gate.resolve();
    const second = await frames.next();
    expect(second.value).toEqual({ seq: 2, text: "第二帧" });
    await frames.return?.(undefined);
  });

  test("没装 provideApiGroups 的装配：/api 行为与今天一致（交上游 404）", async () => {
    const app = await bootstrapApplication({
      providers: [...provideWeb(configureWebStartup({ port: 0 })), ...provideConnection()],
      timeoutMs: 20_000,
    });
    onTestFinished(() => app.dispose().catch(() => {}));
    const origin = "http://127.0.0.1:" + String(app.get(WebServer).port);
    const response = await fetch(origin + "/api/demo/v1/items/i-1");
    expect(response.status).toBe(404);
  });
});
