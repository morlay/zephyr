// 判据（票 53）：真装配（真 `RouterDefault` + 真页面座位 + `ConversationShellStore` + 会话壳两个座位 +
// 内存 history）下，地址是唯一真源：
// - 初始 `/conversations/{id}/trajectory`（刷新深链）：该会话 `store.view` 是 `trajectory`、视图区只渲
//   `conversation.view` 的那一格、头部 `aria-selected` 在 trajectory、地址不被抹；
//   ⚠️ 这一条现在红在 zephyr-ui 路由行的 `strict` 判据（`strictOkOf`）：`conversation.view` 的条目是两个上游包先后登记的，
//   第一批（`chat`）落地时 `ids=['chat']` 不含 `trajectory` → 判未匹配 → `replace('/')` → 规范化回 `/conversations/{id}`；
//   这正是真机「刷新该地址后 URL 回退」的根因。修法在路由行（候选集合应是位置 `@Slot` 元数据声明的 `entries` ∪ 已登记条目），
//   不在本域；修好后这条自然绿（调用栈：`onSlotEntriesChanged → sync → matchOf → replaceAndMatch`）。
// - 点轨迹 tab：`push` 到 `/conversations/{id}/trajectory`，视图区与 `aria-selected` 跟着切；
// - `history.back()`：回会话地址、回默认视图（POP 不被会话反向投影覆盖）；
// - 切会话（无 view 段）：地址跟到新会话的默认地址、回默认视图；
// - 非 `session` 路由不动视图。
//
// 地址驱动是内存 history（不碰 `window.history` / `popstate`）。
/* oxlint-disable react/hooks -- 组件里的 `useSession` / `useConversation` / `useSessions` / `useStore` /
   `useConversationViews` 是渲染器物化的框架 seats（不是 React hooks）。 */
import type {
  SlotScopeAdapter,
  StandardSourceBinding,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import { act, fireEvent, render } from "@testing-library/react";
import {
  bootstrapApplication,
  configure,
  inject,
  Injectable,
  type Context,
  type OnInit,
} from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { ConfigFormsInMemory } from "@morlay/zephyr-app/ui";
import { propertyOf } from "@morlay/zephyr-app/contract";
import type { ReactNode } from "react";
import viewCss from "@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css";
import {
  ConfigForms,
  PageRoute,
  Router,
  SESSION_SCOPE_NAME,
  Seat,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
  type StoreDecl,
} from "@morlay/zephyr-ui/contract";
import {
  MainSlot,
  RootStandardFallback,
  SidebarRightDefault,
  provideUi,
  registerAtRuntime,
} from "@morlay/zephyr-ui/ui";
import { ConversationShellStore } from "../conversation/conversation-shell.store.ts";
import { ConversationSessionSeat } from "../conversation/conversation-session.seat.tsx";
import { ConversationSessionHeaderSeat } from "../conversation/conversation-session-header.seat.tsx";
import { ViewTabLocales } from "../conversation/view-tab-slots.ts";
import {
  ConversationPageSeat,
  ConversationViewPageSeat,
} from "../conversation/conversation-page.seat.tsx";
import { ConversationViewSlot } from "../slots/dsh-client-ui-conversation.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/memory-router.ts";

/** 上游 `locale` / `theme` 行的 `inject` 里点了 `remote` 的名：给一个空壳占住这个名字。 */
@Injectable({ name: "remote" })
class RemoteStub {}

/** `session` 作用域当前的键（用例可改：模拟切会话）。 */
@Injectable()
class SessionKeyCell {
  private value: string;

  private readonly listeners = new Set<() => void>();

  constructor(key: string) {
    this.value = key;
  }

  get key(): string {
    return this.value;
  }

  set(key: string): void {
    this.value = key;
    for (const listener of this.listeners) listener();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

/** `session` 作用域的 `session` 快照（渲染器物化的 `useSession`）。 */
interface SessionSnapshotLike {
  readonly sessionId: string;
  readonly blank: boolean;
  readonly awaitingFirstTurn: boolean;
  readonly running: boolean;
  readonly promptAttempted: boolean;
}

/** 会话内容快照（渲染器物化的 `useConversation`）。 */
const EMPTY_CONVERSATION = { activeTargets: new Set<string>() };

/**
 * 把带 key 的 `session` adapter 装进台账（键变了会通知 —— 路由行据此反向投影）；
 * 另给 `session` / `conversation` 两个标准源（快照按 key 缓存：`useSyncExternalStore` 要稳定引用）。
 */
@Injectable()
class SessionScopeInstaller implements OnInit {
  private readonly slots = inject(Slots);

  private readonly cell = inject(SessionKeyCell);

  onInit(ctx: Context): void {
    const cell = this.cell;
    let sessionSnapshot: SessionSnapshotLike = snapshotOf(cell.key);
    const session = {
      getSnapshot: (): SessionSnapshotLike => sessionSnapshot,
      subscribe: (listener: () => void): (() => void) => cell.subscribe(listener),
    };
    const conversation = {
      getSnapshot: () => EMPTY_CONVERSATION,
      subscribe: () => () => {},
    };
    const ctxOf = new Map<string, object>();
    const bindingOf = (key: string): StandardSourceBinding => {
      const existing = ctxOf.get(key);
      // 会话的 ctx（渲染器物化 strict session 入口时读 binding.ctx.effect）；按会话一份稳定引用。
      const bindingCtx = existing ?? ctx.extend({});
      if (existing === undefined) ctxOf.set(key, bindingCtx);
      return {
        key,
        ctx: bindingCtx,
        hooks: { session, conversation },
        keyedHooks: {},
        props: {},
      } as StandardSourceBinding;
    };
    let cached = bindingOf(cell.key);
    const source = {
      getSnapshot: (): StandardSourceBinding => cached,
      subscribe: (listener: () => void): (() => void) =>
        cell.subscribe(() => {
          if (cached.key !== cell.key) {
            sessionSnapshot = snapshotOf(cell.key);
            cached = bindingOf(cell.key);
          }
          listener();
        }),
    };
    const adapter: SlotScopeAdapter = {
      current: source,
      bindingSource: () => source,
      renderArea: (_binding, props) => props.children,
    };
    ctx.effect(() => {
      this.slots.installScope(SESSION_SCOPE_NAME, adapter);
    });
  }
}

/**
 * 一个会话的 `session` 快照（非空白、已过首轮：视图区要渲染）。
 * @param sessionId - 会话 id。
 * @returns 快照。
 */
function snapshotOf(sessionId: string): SessionSnapshotLike {
  return {
    sessionId,
    blank: false,
    awaitingFirstTurn: false,
    running: false,
    promptAttempted: false,
  };
}

/** 夹具视图条目：`chat`（默认视图，`order 0`）；label 照上游（「对话」），会话头按本仓字典显示「会话」。 */
@Seat(ConversationViewSlot, { entry: { id: "chat", label: "对话", order: 0 } })
class ChatViewSeat extends SlotSeat<typeof ConversationViewSlot> {
  override renderSeat(_props: SlotSeatProps<typeof ConversationViewSlot>): ReactNode {
    return <div data-probe-view="chat" />;
  }
}

/** 夹具视图条目：`trajectory`。 */
@Seat(ConversationViewSlot, { entry: { id: "trajectory", label: "轨迹", order: 1 } })
class TrajectoryViewSeat extends SlotSeat<typeof ConversationViewSlot> {
  override renderSeat(_props: SlotSeatProps<typeof ConversationViewSlot>): ReactNode {
    return <div data-probe-view="trajectory" />;
  }
}

/** 夹具路由：不带 `scope` 的页面（非 session 路由，地址同步不该动视图）。 */
@Seat(MainSlot, { entry: { entry: "probe-notes" }, priority: -1 })
@PageRoute("/notes/{id}")
class ProbeNotesPage extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** root 的替身组件：渲出会话壳的两个座位（头部 + 视图区）。 */
interface RootProbeProps {
  readonly renderSlot: (key: string, owner: object, opts?: object) => ReactNode;
}

/**
 * root 的替身：直接渲会话壳的两个座位（生产里由上游会话壳渲染它们）。
 * @param props - root 的 props（`renderSlot` 由渲染器给）。
 * @returns 会话壳的两格。
 */
function RootProbe(props: RootProbeProps): ReactNode {
  return (
    <div data-probe-root="">
      {props.renderSlot("conversation.session.header", { hideChrome: false })}
      {props.renderSlot("conversation.session", {})}
    </div>
  );
}

/**
 * 声明 `root`（影子覆盖布局壳，`priority: -1`）与它下面的会话壳两格（生产里由上游会话壳声明）。
 *
 * 声明要在会话壳两个座位的 `onInit` 之前落地（清单顺序在它们前面）——位置没声明就注册会抛。
 */
@Injectable()
class RootProbeHost implements OnInit {
  private readonly slots = inject(Slots);

  onInit(ctx: Context): void {
    ctx.effect(() =>
      registerAtRuntime(
        this.slots,
        {
          name: "root",
          priority: -1,
          children: {
            "conversation.session": { kind: "single", scope: "session" },
            "conversation.session.header": { kind: "single", scope: "session" },
          },
        },
        RootProbe,
      ),
    );
  }
}

/** 一次装配的句柄。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly store: ConversationShellStore;
  readonly cell: SessionKeyCell;
  readonly router: Router;
  readonly history: ReturnType<typeof memoryHistoryOf>;
  readonly slots: Slots;
  readonly container: HTMLElement;
  readonly unmount: () => void;
}

/**
 * 装配一次：真 UI 机制（含布局壳与 `SidebarRight`）+ 真路由行 + 真页面座位 + 会话壳 store 与两个座位 +
 * 夹具视图条目，地址驱动是给定的内存 history。
 * @param initial - 装配前的地址（深链 / 刷新）。
 * @returns 装配句柄（含已渲染的会话壳）。
 */
async function mount(initial: string): Promise<Mounted> {
  const history = memoryHistoryOf(initial);
  // 开发者工具开关打开（上游语义：Host 没给值就是关，轨迹视图会被过滤掉）。
  const configForms = new ConfigFormsInMemory();
  Object.defineProperty(configForms, "developerTools", {
    value: { enabled: { getSnapshot: () => true, subscribe: () => () => {} } },
  });

  const cell = new SessionKeyCell("s-1");
  const app = await bootstrapApplication({
    providers: [
      { provide: ConfigForms, useValue: configForms },
      RemoteStub,
      ...provideUi(configure(SidebarRightDefault, { onScreenScope: "session" })),
      RootStandardFallback,
      { provide: SessionKeyCell, useValue: cell },
      SessionScopeInstaller,
      RootProbeHost,
      ProbeNotesPage,
      // 页面座位写在 `ConversationShellStore` 之前（与生产 `provideSessionSlots()` 同一顺序）：
      // store 的 `inject.optional(Router)` 会把路由行拉到它自己之前，而路由行 `onInit` 从座位的
      // `@PageRoute` 登记表建地址表——页面座位排在 store 之后就会被漏掉。
      ConversationPageSeat,
      ConversationViewPageSeat,
      ConversationSessionSeat,
      ChatViewSeat,
      TrajectoryViewSeat,
      ConversationShellStore,
      ConversationSessionHeaderSeat,
      // 视图 tab 的文案字典（会话头座位按视图 id 读它）。
      ViewTabLocales,
      // 路由行写在页面座位之后：它的 `onInit` 从座位的 `@PageRoute` 登记表建地址表。
      ...provideMemoryRouter(history),
    ],
    timeoutMs: 30_000,
  });

  const store = app.get(ConversationShellStore);
  const router = app.get(Router);
  const slots = app.get(Slots);
  const view = render(<>{slots.renderSlot("root", {})}</>);
  return {
    app,
    store,
    cell,
    router,
    history,
    slots,
    container: view.container,
    unmount: () => {
      view.unmount();
    },
  };
}

/**
 * 读会话 store 实例里的 `view`（渲染器物化走 `store.create(scopeKey)`，同一份实例）。
 * @param store - `ConversationShellStore.store`（handle 形态：有 `create`）。
 * @param sessionId - 会话 id。
 * @returns 当前的视图 id。
 */
function viewOf(store: StoreDecl, sessionId: string): unknown {
  if (!("create" in store)) throw new Error("store 要给 create");
  return propertyOf(store.create(sessionId).getSnapshot(), "view");
}

/**
 * 视图区当前渲的是哪一个视图（`data-probe-view`）。
 * @param container - 渲染容器。
 * @returns 视图 id 列表（只该有一个）。
 */
function renderedViews(container: HTMLElement): readonly string[] {
  return [...container.querySelectorAll("[data-probe-view]")].map(
    (node) => node.getAttribute("data-probe-view") ?? "",
  );
}

/**
 * 头部当前被选中的视图 tab（`aria-selected`）：读它的文案（控件 `Tabs` 不给每格带 `data-view`）。
 * @param container - 渲染容器。
 * @returns 选中的 tab 的文案列表（只该有一个）。
 */
function selectedTabs(container: HTMLElement): readonly string[] {
  return [...container.querySelectorAll('[role="tab"][aria-selected="true"]')].map(
    (node) => node.textContent ?? "",
  );
}

/**
 * 按文案找一格视图 tab。
 * @param container - 渲染容器。
 * @param label - 该格的文案（`chat` 取本仓字典、`trajectory` 是「轨迹」）。
 * @returns 那一格，或 `null`。
 */
function viewTab(container: HTMLElement, label: string): Element | null {
  return (
    [...container.querySelectorAll('[role="tab"]')].find((node) => node.textContent === label) ??
    null
  );
}

describe("真装配下的视图切换（票 53）", { timeout: 60_000 }, () => {
  test("刷新到 `/conversations/{id}/trajectory`：地址不被抹，首帧 store.view / 视图区 / 头部 tab 都在 trajectory", async () => {
    const mounted = await mount("/conversations/s-1/trajectory");
    try {
      expect(mounted.history.location.pathname, "合法子视图地址不被抹").toBe(
        "/conversations/s-1/trajectory",
      );
      expect(
        mounted.app.get(Slots) !== undefined && mounted.router.match()?.route.path,
        "命中会话子视图页",
      ).toBe("/conversations/{id}/{view}");
      expect(viewOf(mounted.store.store, "s-1"), "首帧就按地址把视图同步好").toBe("trajectory");
      expect(renderedViews(mounted.container), "视图区只渲 trajectory 那一格").toEqual([
        "trajectory",
      ]);
      expect(
        mounted.container.querySelector("." + (viewCss.viewArea ?? "\u0000")),
        "视图区包上游 `.viewArea`（撑满剩余高度、被输入区压住）",
      ).not.toBeNull();
      expect(selectedTabs(mounted.container), "头部 aria-selected 在轨迹").toEqual(["轨迹"]);
    } finally {
      mounted.unmount();
      await mounted.app.dispose();
    }
  });

  test("点轨迹 tab：push 到子视图地址，视图区与 aria-selected 跟着切；back() 回会话地址与默认视图", async () => {
    const mounted = await mount("/conversations/s-1");
    try {
      expect(mounted.history.location.pathname, "初始落在会话地址").toBe("/conversations/s-1");
      expect(viewOf(mounted.store.store, "s-1"), "地址没 view 段：默认视图").toBe("chat");
      expect(renderedViews(mounted.container), "视图区是 chat").toEqual(["chat"]);
      // tab 文案走本仓 `conversationViewTab` 字典（测试环境 locale 是 en，取到 "Chat"；fixture 的条目 label 是「对话」）。
      expect(selectedTabs(mounted.container), "头部 aria-selected 在会话").toEqual(["Chat"]);

      const tab = viewTab(mounted.container, "轨迹");
      expect(tab, "轨迹 tab 要渲出来").not.toBeNull();
      if (tab !== null) fireEvent.click(tab);

      expect(mounted.history.location.pathname, "点 tab 走 push（新增后退项）").toBe(
        "/conversations/s-1/trajectory",
      );
      expect(viewOf(mounted.store.store, "s-1"), "地址的 view 同步进 store").toBe("trajectory");
      expect(renderedViews(mounted.container), "视图区切到 trajectory").toEqual(["trajectory"]);
      expect(selectedTabs(mounted.container), "头部 aria-selected 切到轨迹").toEqual(["轨迹"]);

      act(() => {
        mounted.history.back();
      });
      expect(mounted.history.location.pathname, "back() 回到会话地址").toBe("/conversations/s-1");
      expect(viewOf(mounted.store.store, "s-1"), "back 回默认视图").toBe("chat");
      expect(renderedViews(mounted.container), "视图区回 chat").toEqual(["chat"]);
      expect(selectedTabs(mounted.container), "头部 aria-selected 回会话").toEqual(["Chat"]);
    } finally {
      mounted.unmount();
      await mounted.app.dispose();
    }
  });

  test("切会话（无 view 段）：地址跟到新会话的默认地址、回默认视图；非 session 路由不动视图", async () => {
    const mounted = await mount("/conversations/s-1");
    try {
      act(() => {
        mounted.router.push("/conversations/s-1/trajectory");
      });
      expect(viewOf(mounted.store.store, "s-1"), "先切到轨迹子视图").toBe("trajectory");

      act(() => {
        mounted.cell.set("s-2");
      });
      expect(mounted.history.location.pathname, "切会话：地址跟到新会话的默认地址").toBe(
        "/conversations/s-2",
      );
      expect(viewOf(mounted.store.store, "s-2"), "新会话是默认视图").toBe("chat");
      expect(renderedViews(mounted.container), "视图区是 chat").toEqual(["chat"]);
      expect(selectedTabs(mounted.container), "头部 aria-selected 在会话").toEqual(["Chat"]);

      act(() => {
        mounted.router.push("/notes/x");
      });
      expect(viewOf(mounted.store.store, "s-2"), "非 session 路由不改视图").toBe("chat");
    } finally {
      mounted.unmount();
      await mounted.app.dispose();
    }
  });
});
