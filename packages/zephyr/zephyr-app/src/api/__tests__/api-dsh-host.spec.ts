// 判据：api-group 在 **dsh 宿主形态**（没有本仓 `ConnectionDefault` 行）下也能结算 REST 路由。
//
// 宿主形态的事实：`/api` 前缀是上游 `client-connection` 的 `apply` 挂的（`auth: "required"`），
// 它的 handler 只是 `webCtx.waterfall('connection/request', req, res, next)`。载体在 `onInit` 里监听这个
// waterfall：认领已注册路由 / `openapi.json` 就结算并写回，不认领就原样 `next()` 放行（**不能先读请求体**，
// 上游 bridge 还要从同一个 `req` 读体）。
//
// 装配走真上游：`@deepseek-ai/dsh-client-connection` 的 `apply` 挂在宿主 ctx 上，我们的 `provideWeb()` 与
// `provideApiGroups()` 用同一份宿主 ctx 装配；准入走宿主 webserver 的 `auth: "required"`，监听器里不重复调
// `admit`（本机不设认证由 `admitLocalPeer` 兜住，与 `ConnectionDefault` 同一口径）。
import * as UpstreamConnectionPlugin from "@deepseek-ai/dsh-client-connection";
import { bootstrapApplication, Logger, type App } from "@morlay/zephyr";
import { Connection, propertyOf } from "@morlay/zephyr-app/contract";
import { z } from "zod";
import { onTestFinished } from "vitest";
import {
  ApiGroup,
  ApiRoute,
  ApiRouter,
  Content,
  Param,
  ok,
  type ApiResult,
} from "@morlay/zephyr-app/api";
import {
  configureWebStartup,
  describe,
  expect,
  provideApiGroups,
  provideWeb,
  test,
  WebServer,
} from "@morlay/zephyr-app/testing";
import { admitLocalPeer } from "../../connection.service.ts";

const ItemSchema = z.object({ id: z.string() });
type Item = z.output<typeof ItemSchema>;

const CreateSchema = z.object({ title: z.string(), count: z.number().int() });
type Create = z.output<typeof CreateSchema>;

@ApiGroup("demo", "v1")
abstract class DemoContract {
  @ApiRoute({
    method: "GET",
    path: "/items/{id}",
    input: { id: Param.Path(z.string()) },
    output: Content.Json(ItemSchema),
  })
  read(_params: { id: string }): Promise<ApiResult<Item>> {
    return Promise.resolve(ok({ id: "" }));
  }

  @ApiRoute({
    method: "POST",
    path: "/create",
    input: { body: Content.Json(CreateSchema) },
    output: Content.Json(CreateSchema),
  })
  create(_params: { body: Create }): Promise<ApiResult<Create>> {
    return Promise.resolve(ok({ title: "", count: 0 }));
  }
}

/** 静音日志（本 spec 只看 HTTP 结果）。 */
class SilentLogger extends Logger {
  error(): void {}

  warn(): void {}

  info(): void {}

  debug(): void {}
}

const SILENT = new SilentLogger();

/**
 * 把上游插件挂到装配 ctx 上（与 `testing/upstream-remote.ts` 同一口径：经反射调 `ctx.plugin`）。
 * @param host - 装配根 ctx（只用到它的 `plugin` 方法）。
 * @param module - 上游插件模块（`apply(ctx)`）。
 */
async function mountPluginOf(host: object, module: object): Promise<void> {
  const plugin = propertyOf(host, "plugin");
  if (typeof plugin !== "function") throw new TypeError("[spec] 装配 ctx 上没有 plugin");
  await Reflect.apply(plugin, host, [module]);
}

/** 起好的一份 dsh 宿主形态装配。 */
interface DshHost {
  readonly app: App;
  readonly origin: string;
}

/**
 * 起 dsh 宿主形态：上游 `client-connection`（`/api` 前缀行 + `connection/request` waterfall）
 * + 我们的 `provideWeb()` 与 `provideApiGroups()`（共用同一份宿主 ctx）。
 * @returns 装配结果与本地 origin。
 */
async function bootDshHost(): Promise<DshHost> {
  const host = await bootstrapApplication({ providers: [] });
  await mountPluginOf(host.ctx, UpstreamConnectionPlugin);
  // 本机部署不设认证：上游 admit 的 401 档放行成 owner peer（与 `ConnectionDefault` 同一口径）。
  admitLocalPeer(host.ctx.get("connection"), SILENT);
  const app = await bootstrapApplication({
    providers: [...provideWeb(configureWebStartup({ port: 0 })), ...provideApiGroups()],
    ctx: host.ctx,
    timeoutMs: 20_000,
  });
  let disposed = false;
  const dispose = async (): Promise<void> => {
    if (disposed) return;
    disposed = true;
    await app.dispose().catch(() => {});
    await host.dispose().catch(() => {});
  };
  onTestFinished(dispose);
  return { app, origin: "http://127.0.0.1:" + String(app.get(WebServer).port) };
}

/** 挂上测试契约并返回载体。 */
function attachDemo(app: App): ApiRouter {
  const router = app.get(ApiRouter);
  router.attach(DemoContract, {
    read: (params: { id: string }) => Promise.resolve(ok({ id: params.id })),
    create: (params: { body: Create }) => Promise.resolve(ok(params.body)),
  });
  return router;
}

describe("api-group 在 dsh 宿主形态（connection/request waterfall）", { timeout: 30_000 }, () => {
  test("命中：GET 路由与 openapi.json 由载体本地结算", async () => {
    const { app, origin } = await bootDshHost();
    attachDemo(app);

    // 模板路由：上游只做 `/api` 前缀转发，`{id}` 的匹配与解码归我们的 `ApiRouter.handle`。
    const item = await fetch(origin + "/api/demo/v1/items/i%207");
    expect(item.status).toBe(200);
    expect(item.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await item.json(), "路径参数按段解码").toEqual({ id: "i 7" });

    const openapi = await fetch(origin + "/api/demo/v1/openapi.json");
    expect(openapi.status).toBe(200);
    const document = z
      .object({ openapi: z.string().startsWith("3.1"), paths: z.record(z.string(), z.unknown()) })
      .parse(await openapi.json());
    expect(Object.keys(document.paths)).toContain("/api/demo/v1/items/{id}");
  });

  test("命中：POST 路由读得到请求体", async () => {
    const { app, origin } = await bootDshHost();
    attachDemo(app);

    const created = await fetch(origin + "/api/demo/v1/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "一篇", count: 2 }),
    });
    expect(created.status).toBe(200);
    expect(await created.json()).toEqual({ title: "一篇", count: 2 });
  });

  test("未命中：交回上游 404；上游 exact 路由照常工作且请求体完整", async () => {
    const { app, origin } = await bootDshHost();
    attachDemo(app);

    const connection = app.get(Connection);
    const disposeRoute = connection.fetch.register({
      path: "/api/upstream/echo",
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request: Request) => Response.json({ body: await request.text() }),
    });

    const missing = await fetch(origin + "/api/ghost/v1/nothing");
    expect(missing.status, "未命中的路径原样交回上游（它自己回 404）").toBe(404);
    const otherVersion = await fetch(origin + "/api/demo/v2/items/i-1");
    expect(otherVersion.status).toBe(404);
    const upstreamRpc = await fetch(origin + "/api/session.export");
    expect(
      upstreamRpc.status,
      "上游自己的 `/api/...` 路径不归我们的 router（不是 startsWith 就认领）",
    ).toBe(404);

    // 未命中路径的 POST：载体**不能**先读 req 的 body，否则上游 bridge 拿到的是空体。
    const payload = JSON.stringify({ probe: "body-intact", n: 42 });
    const echo = await fetch(origin + "/api/upstream/echo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
    });
    expect(echo.status, "上游自己的 exact 路由照常工作").toBe(200);
    expect(await echo.json(), "上游读到的请求体完整").toEqual({ body: payload });

    await disposeRoute();
  });
});
