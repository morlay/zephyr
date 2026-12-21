// 判据：`session-mode` 的 wire 面是**一个** `@ApiGroup` 契约 + **一处**挂载点（实现行的 `onInit`）。
//
// 契约上的 `@ApiGroup("session-mode", "v1")` 与十个 `@ApiRoute` 是声明；`SessionModeEndpointDefault` 在
// `onInit` 里 `ApiRouter.attach` 是挂载。两条一起才有牙：装装配行时十条路由可调；剔掉端点行
// （`without(SessionModeEndpointDefault)`，headless 形态）时一条都不在。
import { bootstrapApplication, type App } from "@morlay/zephyr";
import { ApiRouter, apiContractOf, isApiContract } from "@morlay/zephyr-app/api";
import { remoteGroupOptionsOf } from "@morlay/zephyr-app/contract";
import { SessionModeEndpointDefault } from "@morlay/session-mode/server";
import { describe, expect, test } from "@morlay/session-mode/testing";
import { onTestFinished } from "vitest";
import { SessionModeEndpoint } from "../endpoint/session-mode.endpoint.ts";
import { sessionModeTestProviders } from "./support/session-mode-providers.ts";

// 契约声明的十条路由（method + path + operationId）：就是 `packages/agent-ex/session-mode/.agents/designs/20261217-会话模式的RESTful-api.md` 接口与契约里的资源表。
const ROUTES = [
  "GET /modes listModes",
  "POST /modes createMode",
  "DELETE /modes/{modeId} deleteMode",
  "GET /catalog catalog",
  "GET /sessions/{sessionId}/mode getActive",
  "PUT /sessions/{sessionId}/mode selectMode",
  "PATCH /sessions/{sessionId}/mode/overrides patchOverrides",
  "PUT /sessions/{sessionId}/mode/overrides applyConfig",
  "PUT /sessions/{sessionId}/mode/defaults saveConfig",
  "POST /sessions/{sessionId}/mode/defaults saveAsDefault",
] as const;

const MOUNTED = ROUTES.map((line) => {
  const [method, path] = line.split(" ");
  return (method ?? "") + " /api/session-mode/v1" + (path ?? "");
});

/**
 * 起一份装配：`modes: false` 剔掉模式本体与端点行（headless 形态），否则十条路由都挂上。
 * @param headless - 剔不剔端点行。
 * @returns 装配好的应用。
 */
async function boot(headless: boolean): Promise<App> {
  const app = await bootstrapApplication({
    providers: sessionModeTestProviders(headless ? { modes: false } : {}),
    timeoutMs: 30_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return app;
}

describe("session-mode 组：一个契约面、一处挂载点", () => {
  test('契约是 @ApiGroup("session-mode", "v1")：十条路由与资源表逐条相等', () => {
    expect(isApiContract(SessionModeEndpoint)).toBe(true);
    const meta = apiContractOf(SessionModeEndpoint);
    expect(meta.group).toEqual({ group: "session-mode", version: "v1" });
    expect(
      meta.routes.map((route) => `${route.method} ${route.path} ${route.operationId}`),
    ).toEqual([...ROUTES]);
  });

  test("契约不再声明 remote 组（旧的 remote 面已删）", () => {
    expect(remoteGroupOptionsOf(SessionModeEndpoint)).toBeUndefined();
  });

  test("装装配行时十条路由挂在 /api/session-mode/v1 下", async () => {
    const app = await boot(false);
    const routes = app
      .get(ApiRouter)
      .routes()
      .map((route) => `${route.method} ${route.path}`);
    expect(routes).toEqual([...MOUNTED]);
  });

  test("剔掉端点行（headless 形态）时 /api/session-mode/ 下一条路由也没有", async () => {
    const app = await boot(true);
    const routes = app
      .get(ApiRouter)
      .routes()
      .map((route) => route.path)
      .filter((path) => path.startsWith("/api/session-mode/"));
    expect(routes).toEqual([]);
  });

  test("卸载时摘掉自己的路由（注销函数归实现行）", async () => {
    const app = await boot(false);
    const router = app.get(ApiRouter);
    expect(router.routes().length).toBe(ROUTES.length);
    app.get(SessionModeEndpointDefault).onDispose();
    expect(router.routes()).toEqual([]);
  });
});
