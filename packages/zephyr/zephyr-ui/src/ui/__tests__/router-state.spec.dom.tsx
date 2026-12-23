// 判据（票 08）：地址是状态的真源——用户动作走 `push`（后退项 +1），规范化与上游自发变化走
// `replace`（后退项不增）；前进后退由路由层处理；`/settings` 缺分节落到第一个分节；
// 未知 query 键原样保留、切主路由时 `right.*` 自然保留；路径带会话参数时把该会话设为当前会话；
// 卸载后不再写地址。地址驱动是内存 history（票 54：不靠 `window.history` / `popstate`）。
import {
  bootstrapApplication,
  inject,
  Injectable,
  type OnDispose,
  type OnInit,
  type ProviderEntry,
} from "@morlay/zephyr";
import type { MemoryHistory } from "history";
import type { MainPanelId } from "@deepseek-ai/dsh-client-ui-layout/client";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  LayoutClient,
  PageRoute,
  Router,
  Seat,
  ScopeOpeners,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { registerAtRuntime } from "../slot-registration.ts";
import { MainSlot, ShellOverlaySlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 一个空组件（只为声明位置）。 */
function Blank(): null {
  return null;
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

/**
 * 一个字符串能不能当 `main` 条目键用（品牌只是类型层标记）。
 * @param value - 字符串。
 * @returns 非空为 true。
 */
function isMainPanelId(value: string): value is MainPanelId {
  return value !== "";
}

/** 测试用：声明 `settings.section` 位置（真实装配里由设置壳 / 上游行声明）。 */
@Injectable()
class DeclareSettingsSection implements OnInit {
  private readonly slots = inject(Slots);

  onInit(): void {
    registerAtRuntime(
      this.slots,
      {
        name: "shell.overlay",
        id: "test-declare-settings-section",
        children: { "settings.section": { kind: "list", scope: "root" } },
      },
      Blank,
    );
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

/**
 * 会话详情页：同一个 Layout 的第二个页面类（各占一个 `main` 键）——`conversation-detail` 键 →
 * `/conversations/{id}`；带参数时把那个会话设为当前会话。
 */
@Seat(MainSlot, { entry: { entry: "conversation-detail" } })
@PageRoute("/conversations/{id}", { scope: "session" })
class ConversationDetailSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 新建对话页（`/conversations/new`）。 */
@Seat(MainSlot, { entry: { entry: "conversation.new" } })
@PageRoute("/conversations/new")
class NewConversationSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 设置页（`/settings/{section}`）。 */
@Seat(MainSlot, { entry: { entry: "settings" } })
@PageRoute("/settings/{section}", { slots: [{ position: SettingsSectionSlot, param: "section" }] })
class SettingsSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 第一个分节（注册表里的 `models`）。 */
@Seat(SettingsSectionSlot, { entry: { id: "models" } })
class ModelsSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return null;
  }
}

/** 第二个分节（`general`）。 */
@Seat(SettingsSectionSlot, { entry: { id: "general" } })
class GeneralSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return null;
  }
}

/** 非会话页（带 `{path}` 参数，不该被当成会话参数）。 */
@Seat(MainSlot, { entry: { entry: "files" } })
@PageRoute("/files/{path}", { scope: "root" })
class FilesSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 带参数、`slots` 关联绑非设置位置的页面。 */
@Seat(MainSlot, { entry: { entry: "overlay-page" } })
@PageRoute("/overlay/{id}", { slots: [{ position: ShellOverlaySlot, param: "id" }] })
class OverlayPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** `main` 键不是 `conversations` / `conversation-detail` 的页面（钉「路由行不认键」）。 */
@Seat(MainSlot, { entry: { entry: "custom-page" } })
@PageRoute("/custom/{key}", { scope: "session" })
class CustomPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 参数名换掉的页面（`{sessionId}`）：投射不看参数名。 */
@Seat(MainSlot, { entry: { entry: "talks-page" } })
@PageRoute("/talks/{sessionId}", { scope: "session" })
class TalksPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 浮层位置上的条目：登记序在前、`order` 更大。 */
@Seat(ShellOverlaySlot, { entry: { id: "late-by-order", label: "排后", order: 9 } })
class LateOverlaySeat extends SlotSeat<typeof ShellOverlaySlot> {
  override renderSeat(_props: SlotSeatProps<typeof ShellOverlaySlot>): ReactNode {
    return null;
  }
}

/** 浮层位置上的条目：登记序在后、`order` 最小（缺参数的取值应落到它）。 */
@Seat(ShellOverlaySlot, { entry: { id: "first-by-order", label: "排前", order: -5 } })
class EarlyOverlaySeat extends SlotSeat<typeof ShellOverlaySlot> {
  override renderSeat(_props: SlotSeatProps<typeof ShellOverlaySlot>): ReactNode {
    return null;
  }
}

/** `session` 作用域 opener 的记录面（用例替身用：`useValue` 一个字面量，每轮新建）。 */
@Injectable()
abstract class SessionScopeRecorder {
  abstract record(scope: string, key: string): void;
}

/**
 * 会话作用域的 opener 行（替身）：把 `session` 作用域注册进 `ScopeOpeners`，收到投射就记下来。
 * 真实实现归会话域（那个域的 `SessionOpener` 实现）。
 */
@Injectable()
class SessionScopeOpenerRow implements OnInit, OnDispose {
  private readonly openers = inject(ScopeOpeners);

  private readonly recorder = inject(SessionScopeRecorder);

  private dispose: (() => void) | undefined;

  onInit(): void {
    this.dispose = this.openers.register("session", {
      open: (key) => {
        this.recorder.record("session", key);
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
  /** 这条内存 history（地址读口与后退项条数 `index`）。 */
  readonly history: MemoryHistory;
  /** 这一轮被作用域投射打开的键（`session` 作用域 opener 替身的记录，每轮新建）。 */
  readonly opened: readonly string[];
}

/**
 * 装配一套 UI 链 + 路由行（页面座位在前，`provideRouter` 在后）。
 * @param initial - 初始地址（内存 history 驱动，模拟刷新 / 深链）。
 * @returns 装配、`Router`、`LayoutClient` 与内存 history。
 */
async function mountApp(initial: string = "/"): Promise<Mounted> {
  const history = memoryHistoryOf(initial);
  // 每轮新建的 `session` 作用域 opener（记录被投射过来的键，不共享模块级状态）。
  const opened: string[] = [];
  const sessionScopeOpener: ProviderEntry = {
    provide: SessionScopeRecorder,
    useValue: {
      record: (scope: string, key: string) => {
        opened.push(`${scope}:${key}`);
      },
    },
  };
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      ...provideAbsentScope(),
      sessionScopeOpener,
      SessionScopeOpenerRow,
      DeclareSettingsSection,
      ModelsSectionSeat,
      GeneralSectionSeat,
      ConversationsSeat,
      ConversationDetailSeat,
      NewConversationSeat,
      SettingsSeat,
      FilesSeat,
      CustomPageSeat,
      TalksPageSeat,
      OverlayPageSeat,
      LateOverlaySeat,
      EarlyOverlaySeat,
      ...provideMemoryRouter(history),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
  });
  return { app, router: app.get(Router), layout: app.get(LayoutClient), history, opened };
}

describe("状态层：URL 为真源", () => {
  test("用户动作导航走 push（后退项 +1）", async () => {
    const { router, history } = await mountApp("/");
    const before = history.index;
    router.push("/conversations");
    expect(history.location.pathname).toBe("/conversations");
    expect(history.index).toBe(before + 1);
  });

  test("上游自发变化（点侧栏切面板）走 replace：地址跟着变、后退项不增", async () => {
    const { layout, history } = await mountApp("/conversations");
    const before = history.index;
    layout.selectPanel(mainPanelIdOf("settings"));
    // `settings` 那条路由是带参数段的（`/settings/{section}`）：写回时按第一个分节填上。
    expect(history.location.pathname).toBe("/settings/models");
    expect(history.index).toBe(before);
  });

  test("前进后退：`POP` 由路由层处理，`main` 的选中项与地址相符", async () => {
    const { router, layout, history } = await mountApp("/");
    router.push("/conversations");
    router.push("/conversations/new");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("conversation.new");

    history.back();
    expect(history.location.pathname).toBe("/conversations");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("conversations");
    // `/conversations` 缺参数命中 `/conversations/{sessionId}`（同一条会话页）。
    expect(router.match()?.route.key).toBe("conversations");
    expect(router.match()?.params).toEqual({});

    history.forward();
    expect(history.location.pathname).toBe("/conversations/new");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("conversation.new");
  });

  test("`/settings` 缺分节 → 落到注册表里第一个分节（replace，后退项不增）", async () => {
    const { router, history } = await mountApp("/settings");
    expect(history.location.pathname).toBe("/settings/models");
    expect(history.index).toBe(0);
    expect(router.match()?.params).toEqual({ section: "models" });
  });

  test("不可解析的参数（未注册的分节）保留地址，不静默改掉", async () => {
    const { router, history } = await mountApp("/settings/not-a-section");
    expect(history.location.pathname).toBe("/settings/not-a-section");
    expect(router.match()?.params).toEqual({ section: "not-a-section" });
  });

  test("路径带会话参数时把该会话设为当前会话（参数名从那条 path 取：`{sessionId}` 不写死 `id`）", async () => {
    const { opened, router } = await mountApp("/conversations/abc");
    expect(opened, "记录收到的作用域与键").toEqual(["session:abc"]);
    expect(router.match()?.params).toEqual({ id: "abc" });
  });

  test("没注册 opener 的作用域（`root`）：跳过不抛，也不投射", async () => {
    const { opened, router } = await mountApp("/files/readme.md");
    expect(router.match()?.route.key, "命中的是非会话页").toBe("files");
    expect(opened, "不把任意参数段当会话").toEqual([]);
  });

  test("缺参数的取值走通用口径：该位置按 `order` 取第一条（不是登记序）", async () => {
    const { router, history } = await mountApp("/overlay");
    expect(history.location.pathname, "缺的 id 按 order 取到 first-by-order").toBe(
      "/overlay/first-by-order",
    );
    expect(router.match()?.params).toEqual({ id: "first-by-order" });
  });

  test("query 键域：未知键原样保留，切主路由时 `right.*` 自然保留", async () => {
    const { router, history } = await mountApp("/conversations?foo=1&right.tabs=a");
    router.query("right").write("tabs", "b");
    const params = new URLSearchParams(history.location.search);
    expect(params.get("foo")).toBe("1");
    expect(params.get("right.tabs")).toBe("b");

    router.push("/conversations/new");
    expect(history.location.pathname).toBe("/conversations/new");
    expect(new URLSearchParams(history.location.search).get("right.tabs")).toBe("b");
  });

  test("卸载路由行：不再写地址", async () => {
    const { app, router, history } = await mountApp("/conversations");
    await app.dispose();
    router.push("/conversations/new");
    expect(history.location.pathname).toBe("/conversations");
  });

  test("路由行不认 `main` 键：`custom-page` 键的路由也照常投射", async () => {
    const { opened, layout } = await mountApp("/custom/zzz");
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("custom-page");
    expect(opened).toEqual(["session:zzz"]);
  });

  test("离开带 `scope` 的页面后再回到同一地址：重新投射（去重不跨路由残留）", async () => {
    const { opened, router } = await mountApp("/conversations/abc");
    expect(opened).toEqual(["session:abc"]);
    router.push("/conversations");
    router.push("/conversations/abc");
    expect(opened, "回到同一 `/conversations/abc` 会再投射一次").toEqual([
      "session:abc",
      "session:abc",
    ]);
  });

  test("参数名不写死：`/talks/{sessionId}` 也投射", async () => {
    const { opened } = await mountApp("/talks/xyz");
    expect(opened).toEqual(["session:xyz"]);
  });

  test("`ScopeOpeners.register` 撤销后不再收到调用", async () => {
    const { app } = await mountApp();
    const openers = app.get(ScopeOpeners);
    const seen: string[] = [];
    const off = openers.register("root", {
      open: (key) => {
        seen.push(key);
      },
    });
    openers.open("root", "k1");
    expect(seen).toEqual(["k1"]);
    off();
    openers.open("root", "k2");
    expect(seen, "撤销后不再收到").toEqual(["k1"]);
  });

  test("`ScopeOpeners.open` 容忍异步与同步失败：不冒泡装配", async () => {
    const { app } = await mountApp();
    const openers = app.get(ScopeOpeners);
    openers.register("root", { open: () => Promise.reject(new Error("目录还没就绪")) });
    expect(() => {
      openers.open("root", "k");
    }, "opener 拒 Promise 也不冒泡").not.toThrow();
    openers.register("session-maybe", {
      open: () => {
        throw new Error("目录还没就绪");
      },
    });
    expect(() => {
      openers.open("session-maybe", "k");
    }, "opener 同步抛也不冒泡").not.toThrow();
  });
});
