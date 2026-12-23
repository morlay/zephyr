// 判据（票 38 / 票 54）：`/` 规范化到当前会话地址（读 `session` 作用域的当前资源键，无当前会话时停在 `/`）；
// `/conversations/{id}` 归 `conversation` 键并把参数值投射给 `session` 作用域的 opener；
// `/conversations/{id}/{view}` 归 `conversation-view` 键，`view` 必须是已登记的视图条目之一（未知当未匹配 → `replace` 到 `/`）。
// 地址驱动是内存 history（不靠 `window.history` / `popstate`）。
import type {
  SlotScopeAdapter,
  StandardSourceBinding,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import {
  bootstrapApplication,
  inject,
  Injectable,
  type Context,
  type OnDispose,
  type OnInit,
} from "@morlay/zephyr";
import type { MemoryHistory } from "history";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  LayoutClient,
  PageRoute,
  Router,
  SESSION_SCOPE_NAME,
  ScopeOpeners,
  Seat,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
  type SlotsClient,
} from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { SettingsSectionViewRow } from "../index.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/**
 * 已登记的「视图」条目（用例借设置分节位置代 `conversation.view`：那个位置本批生成物里没有
 * 位置类；`strict` 的语义与具体位置无关）。
 */
@Seat(SettingsSectionSlot, { entry: { id: "models" } })
class ModelsSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return null;
  }
}

/** 会话地址 `/conversations/{id}`：归 `conversation` 键，参数值按 `session` 作用域投射。 */
@Seat(MainSlot, { entry: { entry: "conversation" } })
@PageRoute("/conversations/{id}", { scope: SESSION_SCOPE_NAME, activePanel: "none" })
class ConversationPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 会话子视图 `/conversations/{id}/{view}`：归 `conversation-view` 键，`view` 走严格校验。 */
@Seat(MainSlot, { entry: { entry: "conversation-view" } })
@PageRoute("/conversations/{id}/{view}", {
  slots: [{ position: SettingsSectionSlot, param: "view" }],
  strict: true,
  scope: SESSION_SCOPE_NAME,
  activePanel: "none",
})
class ConversationViewPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 一个非会话页面（`/settings/{section}`）：全局面板，切会话不该改地址。 */
@Seat(MainSlot, { entry: { entry: "settings" } })
@PageRoute("/settings/{section}")
class SettingsProbeSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** `session` 作用域当前键的格子（用例里可改：测「晚到时再判一次」）。 */
@Injectable()
abstract class SessionKeyCell {
  abstract key: string | undefined;
}

/** 把一个带 key 的 `session` adapter 装进台账（最小装配）。 */
@Injectable()
class SessionScopeInstaller implements OnInit {
  private readonly slots = inject(Slots);

  private readonly cell = inject(SessionKeyCell);

  onInit(ctx: Context): void {
    ctx.effect(() => {
      this.slots.installScope("session", scopeAdapterOf(this.cell.key));
    });
  }
}

/**
 * 造一个带 key 的 `session` 作用域 adapter。
 * @param key - 当前会话键（`undefined` = 没有当前会话）。
 * @returns adapter。
 */
function scopeAdapterOf(key: string | undefined): SlotScopeAdapter {
  const binding: StandardSourceBinding = { key, hooks: {}, keyedHooks: {}, props: {} };
  const source = { getSnapshot: () => binding, subscribe: () => () => {} };
  return { current: source, bindingSource: () => source };
}

/** `session` 作用域的 opener 记录器（用例替身）。 */
@Injectable()
abstract class SessionOpened {
  abstract record(key: string): void;
}

/** 注册 `session` 作用域 opener 的行（替身）。 */
@Injectable()
class SessionOpenerRow implements OnInit, OnDispose {
  private readonly openers = inject(ScopeOpeners);

  private readonly opened = inject(SessionOpened);

  private dispose: (() => void) | undefined;

  onInit(): void {
    this.dispose = this.openers.register(SESSION_SCOPE_NAME, {
      open: (key) => {
        this.opened.record(key);
      },
    });
  }

  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }
}

/** 一次装配的结果。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly router: Router;
  readonly layout: LayoutClient;
  readonly slots: SlotsClient;
  readonly history: MemoryHistory;
  readonly opened: string[];
}

/**
 * 装配（当前会话可切换）：`session` adapter 的 `current` 由用例驱动换键（模拟点侧栏切会话）。
 * @param initial - 初始地址（内存 history）。
 * @param initialSession - 初始当前会话键（`undefined` = 新会话空态）。
 * @returns 装配与切换函数。
 */
async function mountSwitchable(initial: string, initialSession: string | undefined) {
  const history = memoryHistoryOf(initial);
  const opened: string[] = [];
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      { provide: SessionOpened, useValue: { record: (key: string) => opened.push(key) } },
      SessionOpenerRow,
      SettingsSectionViewRow,
      ModelsSectionSeat,
      ConversationPageSeat,
      ConversationViewPageSeat,
      SettingsProbeSeat,
      ...provideMemoryRouter(history),
    ],
    timeoutMs: 20_000,
  });
  const slots = app.get(Slots);
  const switchable = switchableSessionOf(initialSession);
  slots.installScope("session", switchable.adapter);
  onTestFinished(async () => {
    await app.dispose();
  });
  return { app, router: app.get(Router), slots, history, use: switchable.use };
}

/**
 * 可切换当前会话键的 `session` 作用域 adapter（`current` 的订阅者会被通知）。
 * @param initial - 初始会话键。
 * @returns adapter 与切换函数。
 */
function switchableSessionOf(initial: string | undefined) {
  let key = initial;
  const listeners = new Set<() => void>();
  const binding = (): StandardSourceBinding => ({ key, hooks: {}, keyedHooks: {}, props: {} });
  const current = {
    getSnapshot: binding,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const adapter: SlotScopeAdapter = { current, bindingSource: () => current };
  return {
    adapter,
    use: (id: string | undefined): void => {
      key = id;
      for (const listener of listeners) listener();
    },
  };
}

/**
 * 装配：UI 链 + 会话 / 视图页面座位 + `session` adapter（可给 key）+ 路由行。
 * @param initial - 初始地址（内存 history）。
 * @param sessionKey - 当前会话键（`undefined` = 没有当前会话；用例显式传）。
 * @returns 装配与对外面。
 */
async function mountApp(
  initial: string,
  sessionKey: string | undefined,
  install = true,
): Promise<Mounted> {
  const history = memoryHistoryOf(initial);
  const cell = { key: sessionKey };
  const opened: string[] = [];
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      { provide: SessionKeyCell, useValue: cell },
      ...(install ? [SessionScopeInstaller] : []),
      { provide: SessionOpened, useValue: { record: (key: string) => opened.push(key) } },
      SessionOpenerRow,
      SettingsSectionViewRow,
      ModelsSectionSeat,
      ConversationPageSeat,
      ConversationViewPageSeat,
      ...provideMemoryRouter(history),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
  });
  return {
    app,
    router: app.get(Router),
    layout: app.get(LayoutClient),
    slots: app.get(Slots),
    history,
    opened,
  };
}

describe("会话即资源路由", () => {
  test("`/` 有当前会话：`replace` 到 `/conversations/{id}`，后退项不增", async () => {
    const { layout, history } = await mountApp("/", "abc");
    expect(history.location.pathname).toBe("/conversations/abc");
    expect(history.index, "replace 不留后退项").toBe(0);
    expect(layout.panelInfo.getSnapshot().activePanelId, "会话页等价于无全局面板").toBeNull();
  });

  test("无当前会话：停在 `/`（不写地址、不跳）", async () => {
    const { layout, history } = await mountApp("/", undefined);
    expect(history.location.pathname).toBe("/");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBeNull();
  });

  test("当前会话晚到：再判一次，`/` 仍会规范化到它", async () => {
    const { slots, history } = await mountApp("/", undefined, false);
    expect(history.location.pathname).toBe("/");
    slots.installScope("session", scopeAdapterOf("late"));
    expect(history.location.pathname, "台账变化后再判一次").toBe("/conversations/late");
  });

  test("`/conversations/abc/{view}` 命中 `conversation-view`，参数都解析出来", async () => {
    const { router, layout } = await mountApp("/conversations/abc/models", "abc");
    expect(
      layout.panelInfo.getSnapshot().activePanelId,
      "会话子视图同样等价于无全局面板",
    ).toBeNull();
    expect(router.match()?.params).toEqual({ id: "abc", view: "models" });
  });

  test("未注册的 `view` 当成未匹配：`replace` 到 `/`（再规范化到当前会话）", async () => {
    const { router, history } = await mountApp("/conversations/abc/unknown-view", "abc");
    expect(router.match()?.route.path, "落到当前会话那条").toBe("/conversations/{id}");
    expect(history.location.pathname).toBe("/conversations/abc");
  });

  test("`/conversations/abc` 命中 `conversation` 键，并把参数值投射给 `session` 作用域的 opener", async () => {
    const { router, layout, opened } = await mountApp("/conversations/abc", "abc");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBeNull();
    expect(router.match()?.params).toEqual({ id: "abc" });
    expect(opened).toEqual(["abc"]);
  });

  test("当前会话变化 → 地址：在 `/` 时切到会话 abc 会 `replace` 到 `/conversations/abc`（不增后退项）", async () => {
    const { use, history } = await mountSwitchable("/", undefined);
    expect(history.location.pathname, "新会话空态停在 `/`").toBe("/");
    const before = history.index;
    use("abc");
    expect(history.location.pathname).toBe("/conversations/abc");
    expect(history.index, "replace 不增后退项").toBe(before);
  });

  test("在 `/settings/*` 真切会话：`replace` 到会话地址（离开全局面板）；首次绑定不算切会话", async () => {
    const { use, history } = await mountSwitchable("/settings/models", undefined);
    expect(history.location.pathname).toBe("/settings/models");
    use("abc");
    expect(history.location.pathname, "首次绑定不算切会话：地址保持").toBe("/settings/models");
    use("xyz");
    expect(history.location.pathname, "真正切会话离开全局面板").toBe("/conversations/xyz");
  });

  test("在会话页上切到另一个会话：地址跟着换成新会话", async () => {
    const { use, history } = await mountSwitchable("/conversations/abc", "abc");
    expect(history.location.pathname).toBe("/conversations/abc");
    use("xyz");
    expect(history.location.pathname).toBe("/conversations/xyz");
  });

  test("在 `/conversations/abc/{view}` 时 `sync` 不丢 `view` 段（地址保持）", async () => {
    const { router, history } = await mountSwitchable("/conversations/abc/models", "abc");
    expect(history.location.pathname, "投影用当前命中那条派生，保留 view").toBe(
      "/conversations/abc/models",
    );
    expect(router.match()?.params).toEqual({ id: "abc", view: "models" });
  });

  test("`push` 到 `/conversations/abc/{view}` 后地址保持（不被反向投影改回）", async () => {
    const { router, history } = await mountSwitchable("/conversations/abc", "abc");
    router.push("/conversations/abc/models");
    expect(history.location.pathname).toBe("/conversations/abc/models");
    expect(router.match()?.params).toEqual({ id: "abc", view: "models" });
  });

  test("在 `/conversations/abc/{view}` 切到会话 xyz：回默认视图（无 view 段）", async () => {
    const { use, history } = await mountSwitchable("/conversations/abc/models", "abc");
    use("xyz");
    expect(history.location.pathname).toBe("/conversations/xyz");
  });
});
