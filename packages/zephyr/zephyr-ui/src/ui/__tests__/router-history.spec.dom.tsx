// 判据（票 54）：路由行的地址驱动走注入的 `history` 实例（`RouterHistory`：生产是 `createBrowserHistory()`，
// 用例里是 `createMemoryHistory`）。所有地址变化（push / replace / POP）只从 `history.listen` 一个入口进
// `sync`；`POP` 不做会话反向投影；`strict` 的候选集合 = `@Slot` 元数据 `entries` ∪ 已登记条目 id——
// 条目由多个上游包先后登记，只登记了一段时不误判另一个合法值（B3 集成用例钉出的 bug）。
// 本文件全部用例用内存 history 驱动，不碰 `window.history` / `window.location` / `popstate`。
import {
  bootstrapApplication,
  inject,
  Injectable,
  type Context,
  type OnInit,
  type ProviderEntry,
} from "@morlay/zephyr";
import type { MemoryHistory } from "history";
import type { MainPanelId } from "@deepseek-ai/dsh-client-ui-layout/client";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import type {
  SlotScopeAdapter,
  StandardSourceBinding,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import {
  LayoutClient,
  PageRoute,
  Router,
  SESSION_SCOPE_NAME,
  Seat,
  Slot,
  SlotPosition,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
  type SlotsClient,
} from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { SettingsSectionViewRow } from "../index.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { registerAtRuntime } from "../slot-registration.ts";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { SettingsActionSlot, SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 一个空组件（只为声明位置 / 占条目）。 */
function Blank(): null {
  return null;
}

/**
 * 一个字符串能不能当 `main` 的条目键用（品牌只是类型层标记）。
 * @param value - 字符串。
 * @returns 非空为 true。
 */
function isMainPanelId(value: string): value is MainPanelId {
  return value !== "";
}

/**
 * 把字面量当 `main` 条目键用（品牌只是类型层防混用标记，运行期就是同一个字符串）。
 * @param value - 用例里的字面量。
 * @returns 同一个字符串，类型上是 `MainPanelId`。
 */
function mainPanelIdOf(value: string): MainPanelId {
  if (!isMainPanelId(value)) throw new Error("main 键不能为空");
  return value;
}

/** `conversation.view` 的键（用例自造的位置替身：生成物里本包没有那个位置类）。 */
const VIEW_SLOT_KEY = "conversation.view";

/**
 * `conversation.view` 的位置替身：`@Slot` 元数据声明条目全集 `['chat', 'trajectory']`（真实装配里由上游
 * 两个包先后登记这两条）。
 */
@Slot({ key: VIEW_SLOT_KEY, kind: "list", scope: "root", entries: ["chat", "trajectory"] })
abstract class ConversationViewProbeSlot extends SlotPosition {}

/** 视图条目之一（先登记的 `chat`）。 */
@Seat(ConversationViewProbeSlot, { entry: { id: "chat", label: "对话", order: 0 } })
class ChatViewSeat extends SlotSeat<typeof ConversationViewProbeSlot> {
  override renderSeat(_props: SlotSeatProps<typeof ConversationViewProbeSlot>): ReactNode {
    return null;
  }
}

/** 视图条目之二（后登记的 `trajectory`）。 */
@Seat(ConversationViewProbeSlot, { entry: { id: "trajectory", label: "轨迹", order: 1 } })
class TrajectoryViewSeat extends SlotSeat<typeof ConversationViewProbeSlot> {
  override renderSeat(_props: SlotSeatProps<typeof ConversationViewProbeSlot>): ReactNode {
    return null;
  }
}

/** `settings.section` 位置上的第一个条目（`/settings` 缺分节规范化到它）。 */
@Seat(SettingsSectionSlot, { entry: { id: "models", label: "模型", order: 0 } })
class ModelsSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return null;
  }
}

/** 对话管理页：`conversations` 键 → `/conversations`。 */
@Seat(MainSlot, { entry: { entry: "conversations" } })
@PageRoute("/conversations")
class ConversationsSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 会话页：`conversation` 键 → `/conversations/{id}`（参数值按 `session` 作用域投射）。 */
@Seat(MainSlot, { entry: { entry: "conversation" } })
@PageRoute("/conversations/{id}", { scope: SESSION_SCOPE_NAME, activePanel: "none" })
class ConversationPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 会话子视图：`conversation-view` 键 → `/conversations/{id}/{view}`（`view` 走严格校验）。 */
@Seat(MainSlot, { entry: { entry: "conversation-view" } })
@PageRoute("/conversations/{id}/{view}", {
  slots: [{ position: ConversationViewProbeSlot, param: "view" }],
  strict: true,
  scope: SESSION_SCOPE_NAME,
  activePanel: "none",
})
class ConversationViewPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/**
 * 元数据**没有** `entries` 的 strict 路由：候选集合只剩已登记条目（空集合按判据不足不判失败——退回现状）。
 * 位置借 `settings.action`（生成物 `list` 位置，`@Slot` 没声明 `entries`）。
 */
@Seat(MainSlot, { entry: { entry: "legacy-view" } })
@PageRoute("/legacy/{id}/{view}", {
  slots: [{ position: SettingsActionSlot, param: "view" }],
  strict: true,
  scope: SESSION_SCOPE_NAME,
  activePanel: "none",
})
class LegacyViewPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 设置页：`settings` 键 → `/settings/{section}`（缺分节规范化到第一个条目）。 */
@Seat(MainSlot, { entry: { entry: "settings" } })
@PageRoute("/settings/{section}", {
  slots: [{ position: SettingsSectionSlot, param: "section" }],
})
class SettingsSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** `session` 作用域当前键的格子（用例里可给：`undefined` = 没有当前会话）。 */
@Injectable()
abstract class SessionKeyCell {
  abstract readonly key: string | undefined;
}

/** 把带 key 的 `session` adapter 装进台账（最小装配）。 */
@Injectable()
class SessionScopeInstaller implements OnInit {
  private readonly slots = inject(Slots);

  private readonly cell = inject(SessionKeyCell);

  onInit(ctx: Context): void {
    ctx.effect(() => {
      this.slots.installScope(SESSION_SCOPE_NAME, scopeAdapterOf(this.cell.key));
    });
  }
}

/**
 * 造一个带 key 的 `session` 作用域 adapter（没有变更订阅：当前会话不变）。
 * @param key - 当前会话键（`undefined` = 没有当前会话）。
 * @returns adapter。
 */
function scopeAdapterOf(key: string | undefined): SlotScopeAdapter {
  const binding: StandardSourceBinding = { key, hooks: {}, keyedHooks: {}, props: {} };
  const source = { getSnapshot: () => binding, subscribe: () => () => {} };
  return { current: source, bindingSource: () => source };
}

/** 可切换当前会话键的 `session` 作用域 adapter。 */
interface SwitchableSession {
  readonly adapter: SlotScopeAdapter;
  readonly use: (id: string | undefined) => void;
}

/**
 * 造一个可切换当前会话键的 `session` 作用域 adapter（模拟真机会话恢复晚绑定 / 切会话）。
 * @param initial - 初始会话键（`undefined` = 还没有当前会话）。
 * @returns adapter 与切换函数。
 */
function switchableSessionOf(initial: string | undefined): SwitchableSession {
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

/** `session` 作用域 adapter 的格子（可切换 `current` 的那种）。 */
@Injectable()
abstract class SessionAdapterCell {
  abstract readonly adapter: SlotScopeAdapter;
}

/** 把给定的 `session` adapter 装进台账。 */
@Injectable()
class InstallSessionAdapter implements OnInit {
  private readonly slots = inject(Slots);

  private readonly cell = inject(SessionAdapterCell);

  onInit(ctx: Context): void {
    ctx.effect(() => {
      this.slots.installScope(SESSION_SCOPE_NAME, this.cell.adapter);
    });
  }
}

/** 测试用：声明 `conversation.view` 与 `settings.action` 两个位置（真实装配里由上游行声明）。 */
@Injectable()
class DeclareProbeSlots implements OnInit {
  private readonly slots = inject(Slots);

  onInit(): void {
    registerAtRuntime(
      this.slots,
      {
        name: "shell.overlay",
        id: "test-declare-probe-slots",
        children: {
          [VIEW_SLOT_KEY]: { kind: "list", scope: "root" },
          "settings.action": { kind: "list", scope: "root" },
        },
      },
      Blank,
    );
  }
}

/** 一次装配的结果。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly router: Router;
  readonly layout: LayoutClient;
  readonly slots: SlotsClient;
  readonly history: MemoryHistory;
}

/** 视图条目的登记程度（真实装配里由上游两包先后登记：先 `chat`，后 `trajectory`）。 */
type ViewEntries = "none" | "chat" | "all";

/** 装配时可调的旋钮。 */
interface MountOptions {
  /** 当前会话键（缺省 `"abc"`）。 */
  readonly sessionKey?: string | undefined;
  /**
   * 视图条目的登记程度（缺省 `"all"`：两段都登记完；`"chat"` = 只登记了一段（部分登记，本 bug 的场景）；
   * `"none"` = 位置已声明但一条都没登记）。
   */
  readonly viewEntries?: ViewEntries;
}

/**
 * 页面座位与位置声明行（两种装配共用）。
 * @param viewEntries - 视图条目的登记程度。
 * @returns provider 清单。
 */
function seatProviders(viewEntries: ViewEntries): ProviderEntry[] {
  return [
    SettingsSectionViewRow,
    DeclareProbeSlots,
    ModelsSectionSeat,
    ...(viewEntries === "all"
      ? [ChatViewSeat, TrajectoryViewSeat]
      : viewEntries === "chat"
        ? [ChatViewSeat]
        : []),
    ConversationsSeat,
    ConversationPageSeat,
    ConversationViewPageSeat,
    LegacyViewPageSeat,
    SettingsSeat,
  ];
}

/**
 * 装配一套 UI 链 + 页面座位 + 路由行（地址驱动是给定的内存 history）。
 * @param initial - 初始地址（模拟刷新 / 深链）。
 * @param options - 装配旋钮。
 * @returns 装配与对外面。
 */
async function mountApp(
  initial: string | readonly string[],
  options: MountOptions = {},
): Promise<Mounted> {
  const viewEntries = options.viewEntries ?? "all";
  const sessionKey = "sessionKey" in options ? options.sessionKey : "abc";
  const history = memoryHistoryOf(initial);
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      { provide: SessionKeyCell, useValue: { key: sessionKey } },
      SessionScopeInstaller,
      ...seatProviders(viewEntries),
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
  };
}

/**
 * 装配一套 UI 链 + 页面座位 + 路由行，`session` 作用域的当前键**可切换**
 * （模拟真机刷新时当前会话恢复晚绑定、以及切会话）。
 * @param initial - 初始地址（内存 history）。
 * @param initialSession - 初始当前会话键（`undefined` = 还没有当前会话）。
 * @returns 装配、对外面与切换函数。
 */
async function mountSwitchableSession(
  initial: string,
  initialSession: string | undefined,
): Promise<Mounted & { readonly useSession: (id: string | undefined) => void }> {
  const history = memoryHistoryOf(initial);
  const session = switchableSessionOf(initialSession);
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      { provide: SessionAdapterCell, useValue: { adapter: session.adapter } },
      InstallSessionAdapter,
      ...seatProviders("all"),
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
    useSession: session.use,
  };
}

/** 一次 `subscribeApplied` 收到的命中摘要（断言里写死字面量）。 */
interface Applied {
  readonly path: string;
  readonly params: Readonly<Record<string, string>>;
}

/**
 * 把 `subscribeApplied` 收到的东西收成摘要。
 * @param seen - 收到列表。
 * @param match - 这次同步的命中结果。
 */
function recordApplied(
  seen: Applied[],
  match: { route: { path: string }; params: Readonly<Record<string, string>> },
): void {
  seen.push({ path: match.route.path, params: match.params });
}

describe("路由行的地址驱动：内存 history（不依赖 window.history / popstate）", () => {
  test("初始地址 /conversations/abc/trajectory（模拟刷新）：命中子视图、地址不被抹", async () => {
    const { router, history } = await mountApp("/conversations/abc/trajectory");
    expect(history.location.pathname).toBe("/conversations/abc/trajectory");
    expect(router.match()?.route.path).toBe("/conversations/{id}/{view}");
    expect(router.match()?.params).toEqual({ id: "abc", view: "trajectory" });
    expect(router.match()?.params.view).toBe("trajectory");
  });

  test("这条地址上的同步把 `params.view === 'trajectory'` 交给 `subscribeApplied`", async () => {
    const { router, history } = await mountApp("/conversations/abc/trajectory");
    const applied: Applied[] = [];
    router.subscribeApplied((match) => {
      recordApplied(applied, match);
    });
    history.replace("/conversations/abc/trajectory");
    expect(applied).toEqual([
      { path: "/conversations/{id}/{view}", params: { id: "abc", view: "trajectory" } },
    ]);
  });

  test("push 子视图：新增后退项、match 与 `subscribeApplied` 都切到子视图", async () => {
    const { router, history } = await mountApp("/conversations/abc");
    const applied: Applied[] = [];
    router.subscribeApplied((match) => {
      recordApplied(applied, match);
    });
    expect(history.index).toBe(0);
    router.push("/conversations/abc/trajectory");
    expect(history.index).toBe(1);
    expect(history.location.pathname).toBe("/conversations/abc/trajectory");
    expect(router.match()?.params).toEqual({ id: "abc", view: "trajectory" });
    expect(applied).toEqual([
      { path: "/conversations/{id}/{view}", params: { id: "abc", view: "trajectory" } },
    ]);
  });

  test("`back()`（POP）回到会话地址，地址不被反向投影覆盖", async () => {
    const { router, history, layout } = await mountApp("/conversations/abc");
    router.push("/conversations/abc/trajectory");
    expect(history.index).toBe(1);
    history.back();
    expect(history.index).toBe(0);
    expect(history.location.pathname).toBe("/conversations/abc");
    expect(router.match()?.route.path).toBe("/conversations/{id}");
    expect(router.match()?.params).toEqual({ id: "abc" });
    expect(layout.panelInfo.getSnapshot().activePanelId, "会话页等价于无全局面板").toBeNull();
  });

  test("刷新深链 + 当前会话晚绑定：current 绑到地址里的会话时不投影（view 段不被抹）", async () => {
    const { router, history, useSession } = await mountSwitchableSession(
      "/conversations/abc/trajectory",
      undefined,
    );
    expect(history.location.pathname, "current 还空着：地址原样").toBe(
      "/conversations/abc/trajectory",
    );
    const applied: Applied[] = [];
    router.subscribeApplied((match) => {
      recordApplied(applied, match);
    });

    // 会话恢复晚到：current undefined → abc（地址里的会话参数已经是它）→ 不投影、地址原样。
    useSession("abc");
    await Promise.resolve();
    expect(history.location.pathname, "晚绑定不抹 view 段").toBe("/conversations/abc/trajectory");
    expect(router.match()?.route.path).toBe("/conversations/{id}/{view}");
    expect(router.match()?.params).toEqual({ id: "abc", view: "trajectory" });
    expect(applied.at(-1)).toEqual({
      path: "/conversations/{id}/{view}",
      params: { id: "abc", view: "trajectory" },
    });

    // 同会话重绑（current 还是 abc）：同样不动地址。
    useSession("abc");
    await Promise.resolve();
    expect(history.location.pathname).toBe("/conversations/abc/trajectory");
    expect(router.match()?.params).toEqual({ id: "abc", view: "trajectory" });

    // 真切会话（地址里是旧会话 abc、current 是新会话 xyz）：回默认会话地址（无 view 段）。
    useSession("xyz");
    expect(history.location.pathname).toBe("/conversations/xyz");
    expect(router.match()?.route.path).toBe("/conversations/{id}");
    expect(router.match()?.params).toEqual({ id: "xyz" });
  });

  test("直开 `/settings/models` + 当前会话晚绑定：地址保持（不跳会话页）；真切会话才离开面板", async () => {
    const { router, history, useSession, layout } = await mountSwitchableSession(
      "/settings/models",
      undefined,
    );
    expect(history.location.pathname, "current 还空着：地址原样").toBe("/settings/models");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("settings");

    // 会话恢复晚到（首次绑定）：不算切会话，设置页不跳走。
    useSession("abc");
    await Promise.resolve();
    expect(history.location.pathname, "晚绑定不跳会话页").toBe("/settings/models");
    expect(router.match()?.route.path).toBe("/settings/{section}");
    expect(router.match()?.params).toEqual({ section: "models" });

    // 真切会话（abc → xyz）：离开全局面板到会话地址。
    useSession("xyz");
    expect(history.location.pathname).toBe("/conversations/xyz");
    expect(router.match()?.route.path).toBe("/conversations/{id}");
    expect(router.match()?.params).toEqual({ id: "xyz" });
  });

  test("直开 `/` + 当前会话晚绑定：规范化到 `/conversations/abc`", async () => {
    const { router, history, useSession } = await mountSwitchableSession("/", undefined);
    expect(history.location.pathname, "current 还空着：停在 `/`").toBe("/");
    useSession("abc");
    await Promise.resolve();
    expect(history.location.pathname).toBe("/conversations/abc");
    expect(router.match()?.route.path).toBe("/conversations/{id}");
    expect(router.match()?.params).toEqual({ id: "abc" });
  });

  test("replace 规范化保留 query：`/settings?probe=1` → 第一个分节的地址，query 不丢", async () => {
    const { router, history } = await mountApp("/settings?probe=1");
    expect(history.location.pathname).toBe("/settings/models");
    expect(history.location.search).toBe("?probe=1");
    expect(history.index, "规范化走 replace，不增后退项").toBe(0);
    expect(router.match()?.params).toEqual({ section: "models" });
  });

  test("query.write 走 replace 且不吞别的命名空间：`foo` 留着，`right.tabs` 改掉", async () => {
    const { router, history } = await mountApp("/conversations/abc?foo=1&right.tabs=a");
    router.query("right").write("tabs", "b");
    expect(history.index, "写 query 不增后退项").toBe(0);
    const params = new URLSearchParams(history.location.search);
    expect(params.get("foo")).toBe("1");
    expect(params.get("right.tabs")).toBe("b");
    expect(history.location.pathname).toBe("/conversations/abc");
    expect(router.query("right").read("tabs")).toBe("b");
  });

  test("strict 部分登记（只登记了 chat）：`/conversations/abc/trajectory` 仍命中、地址不被 replace", async () => {
    const { router, history } = await mountApp("/conversations/abc/trajectory", {
      viewEntries: "chat",
    });
    expect(history.location.pathname).toBe("/conversations/abc/trajectory");
    expect(router.match()?.route.path).toBe("/conversations/{id}/{view}");
    expect(router.match()?.params).toEqual({ id: "abc", view: "trajectory" });
    expect(history.index).toBe(0);
  });

  test("随后登记 trajectory：仍命中（候选集合是元数据全集 ∪ 已登记）", async () => {
    const { router, history, slots } = await mountApp("/conversations/abc/trajectory", {
      viewEntries: "chat",
    });
    registerAtRuntime(slots, { name: VIEW_SLOT_KEY, id: "trajectory", label: "轨迹" }, Blank);
    await Promise.resolve();
    expect(history.location.pathname).toBe("/conversations/abc/trajectory");
    expect(router.match()?.route.path).toBe("/conversations/{id}/{view}");
    expect(router.match()?.params).toEqual({ id: "abc", view: "trajectory" });
  });

  test("一条都没登记：元数据 `entries` 是全集，合法值仍命中、地址不被抹", async () => {
    const { router, history } = await mountApp("/conversations/abc/trajectory", {
      viewEntries: "none",
    });
    expect(history.location.pathname).toBe("/conversations/abc/trajectory");
    expect(router.match()?.route.path).toBe("/conversations/{id}/{view}");
    expect(router.match()?.params).toEqual({ id: "abc", view: "trajectory" });
  });

  test("未知 view（既不在元数据也不在已登记）：仍判未匹配（`replace` 到 `/` → 当前会话地址）", async () => {
    const { router, history } = await mountApp("/conversations/abc/unknown-view", {
      viewEntries: "chat",
    });
    expect(history.location.pathname).toBe("/conversations/abc");
    expect(history.index).toBe(0);
    expect(router.match()?.route.path).toBe("/conversations/{id}");
  });

  test("元数据没声明 entries：位置还没有条目时不判失败（退回现状）", async () => {
    const { router, history } = await mountApp("/legacy/abc/trajectory");
    expect(history.location.pathname).toBe("/legacy/abc/trajectory");
    expect(router.match()?.route.path).toBe("/legacy/{id}/{view}");
    expect(router.match()?.params).toEqual({ id: "abc", view: "trajectory" });
  });

  test("元数据没声明 entries：登记了条目后非空且不含的值判未匹配", async () => {
    const { router, history, slots } = await mountApp("/legacy/abc/known");
    registerAtRuntime(slots, { name: "settings.action", id: "known", label: "已知" }, Blank);
    await Promise.resolve();
    history.push("/legacy/abc/unknown-view");
    expect(history.location.pathname).toBe("/conversations/abc");
    expect(router.match()?.route.path).toBe("/conversations/{id}");
  });

  test("未匹配地址 `replace` 到 `/`（不增后退项）再规范到当前会话地址", async () => {
    const { router, history } = await mountApp("/nope");
    expect(history.location.pathname).toBe("/conversations/abc");
    expect(history.index).toBe(0);
    expect(router.match()?.route.path).toBe("/conversations/{id}");
  });

  test("没有当前会话：`/` 停在 `/`（不被规范化改写）", async () => {
    const { router, history } = await mountApp("/", { sessionKey: undefined });
    expect(history.location.pathname).toBe("/");
    expect(router.match()?.route.path).toBe("");
  });

  test("上游自发变化（点侧栏切面板）走 replace：地址跟着变、后退项不增", async () => {
    const { layout, history } = await mountApp("/conversations/abc");
    expect(history.index).toBe(0);
    layout.selectPanel(mainPanelIdOf("settings"));
    expect(history.location.pathname).toBe("/settings/models");
    expect(history.index, "上游变化走 replace").toBe(0);
  });
});
