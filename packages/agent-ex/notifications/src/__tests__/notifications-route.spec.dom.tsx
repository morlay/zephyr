// 装配级（票 S）：`provideNotificationsUi()` 与 `provideRouter()` 一起装时，`/notifications` 要在地址表里——
// 初始地址就是 `/notifications`（刷新 / 深链）也命中它、把 `main` 切到通知面板，并真的渲染出面板。
//
// 根因（这条用例守的就是它）：`RouterDefault.onInit` 从 `@PageRoute` 登记表建地址表，而带 `inject.optional(Router)`
// 的行（会话界面里那些）会把路由行提前——`provideNotificationsUi()` 排在那之后，它的页面座位 `@PageRoute`
// 登记晚于首次建表，于是 `/notifications` 不在表里，刷新时未匹配被 `replace` 成 `/`。
import { createMemoryHistory, type MemoryHistory } from "history";
import { bootstrapApplication, configure, without } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished, vi } from "vitest";
import {
  ClientConnectionDefault,
  ConfigFormsInMemory,
  RemoteClient,
  provideClientConnection,
} from "@morlay/zephyr-app/ui";
import {
  LayoutClient,
  PageRouteTableRef,
  Router,
  RouterHistory,
  UiRendererClient,
} from "@morlay/zephyr-ui/contract";
import { provideAbsentScope } from "@morlay/zephyr-ui/testing";
import { RootStandardFallback, provideRouter, provideUi } from "@morlay/zephyr-ui/ui";
import { PANEL_ID, PANEL_PATH } from "../ui/notifications.panel.ts";
import { provideNotificationsUi } from "../ui/notifications.provide.ts";

const HOST = "http://127.0.0.1:7331";

/** 转发面的替身：`ThemeDefault` 的上游 inject 声明里有 `remote`，装配期要它在场。 */
const remoteStub = {
  $mount: async () => async () => {},
  invoke: async () => ({ ok: true, value: undefined }),
};

/** 空列表的假 fetch：轮询行 `onInit` 会拉一次列表（不碰真网络）。 */
const fakeListFetch: typeof globalThis.fetch = async () =>
  new Response(JSON.stringify({ items: [] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

/** 装一份：全量 UI 链 + 通知的浏览器半 + 路由行（地址驱动换成给定的内存 history）。 */
async function bootAt(initial: string): Promise<{
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly history: MemoryHistory;
}> {
  const history = createMemoryHistory({ initialEntries: [initial] });
  vi.stubGlobal("fetch", fakeListFetch);
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      ...provideClientConnection(configure(ClientConnectionDefault, { origin: HOST })),
      ...provideUi(),
      { provide: RemoteClient, useValue: remoteStub },
      RootStandardFallback,
      ...provideAbsentScope(),
      ...provideNotificationsUi(),
      // 路由行写在页面座位之后（装配面的口径）；地址驱动换成内存 history。
      ...provideRouter(without(RouterHistory)),
      { provide: RouterHistory, useValue: { history } },
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
  });
  return { app, history };
}

/** 把装配好的树挂到 `#root`，等通知面板出现在 DOM 里。 */
async function mountDom(
  app: Awaited<ReturnType<typeof bootstrapApplication>>,
): Promise<HTMLElement> {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById("root");
  if (container === null) throw new Error("测试夹具缺 #root");
  const unmount: () => void = app.get(UiRendererClient).mount(container);
  onTestFinished(() => {
    unmount();
  });
  await vi.waitFor(
    () => {
      expect(container.querySelector("[data-role='notifications-panel']")).toBeTruthy();
    },
    { timeout: 20_000, interval: 20 },
  );
  return container;
}

describe("通知的路由登记（装配级）", () => {
  test("地址表含 `/notifications`；初始地址就是它时不改地址、把 main 切到通知面板", async () => {
    const { app, history } = await bootAt(PANEL_PATH);
    const paths = app.get(PageRouteTableRef).table.map((spec) => spec.path);
    expect(paths).toContain(PANEL_PATH);
    // 刷新 / 深链等价：地址没被未匹配回退抹成 `/`。
    expect(history.location.pathname).toBe(PANEL_PATH);
    expect(app.get(Router).match()?.route.path).toBe(PANEL_PATH);
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBe(PANEL_ID);
  });

  test("从别的地址导航到 `/notifications` 与刷新等价：都渲染出通知面板", async () => {
    const { app, history } = await bootAt("/");
    app.get(Router).push(PANEL_PATH);
    expect(history.location.pathname).toBe(PANEL_PATH);
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBe(PANEL_ID);
    const container = await mountDom(app);
    expect(container.querySelector("[data-role='notifications-panel']")).toBeTruthy();
  });

  test("初始地址就是 `/notifications` 时也渲染出通知面板（刷新路径）", async () => {
    const { app } = await bootAt(PANEL_PATH);
    const container = await mountDom(app);
    expect(container.querySelector("[data-role='notifications-panel']")).toBeTruthy();
  });
});
