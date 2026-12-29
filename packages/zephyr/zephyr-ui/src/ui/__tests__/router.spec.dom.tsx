// 判据（票 07 / 票 28）：地址声明在座位类上（`@PageRoute(path, { slots })`），`provideRouter()` 无参从
// 装配期登记表建内存地址表：四种写错装配期抛（来源非 `main` 座位 / 同 `path` 两条 / `path` 含 `.` /
// `path` 不以 `/` 开头）、静态段优先、缺参数命中（`/conversations` → `/conversations/{id}`）、
// 未匹配地址 `replace` 到 `/`（不留后退项）、root 回当前会话、`push` 与 `onChange`、query 键域、
// 只读表读口、不装路由行时行为不变。
import {
  bootstrapApplication,
  inject,
  Injectable,
  type OnInit,
  type ProviderEntry,
} from "@morlay/zephyr";
import type { MemoryHistory } from "history";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  LayoutClient,
  PageRoute,
  PageRouteTableRef,
  Router,
  Seat,
  SlotSeat,
  messageOf,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { RouterDefault, provideRouter } from "../index.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { MainSlot, SidebarSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 对话管理页：`conversations` 键 → `/conversations`。 */
@Seat(MainSlot, { entry: { entry: "conversations" } })
@PageRoute("/conversations")
class ConversationsSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/**
 * 会话详情页：同一个 Layout 的第二个页面类，各占一个 `main` 键——`conversation-detail` 键 →
 * `/conversations/{id}`（参数由页面从路由读）。
 */
@Seat(MainSlot, { entry: { entry: "conversation-detail" } })
@PageRoute("/conversations/{id}")
class ConversationDetailSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 新建对话页（`/conversations/new`）：静态段优先于参数段。 */
@Seat(MainSlot, { entry: { entry: "conversation.new" } })
@PageRoute("/conversations/new")
class NewConversationSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 设置页（`/settings/{section}`）。 */
@Seat(MainSlot, { entry: { entry: "settings" } })
@PageRoute("/settings/{section}")
class SettingsSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** `@PageRoute` 标在非 `main` 位置的座位上：装配期必须抛。 */
@Seat(SidebarSlot)
@PageRoute("/side")
class SidePageSeat extends SlotSeat<typeof SidebarSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SidebarSlot>): ReactNode {
    return null;
  }
}

/** 同 `path` 的两条之一。 */
@Seat(MainSlot, { entry: { entry: "dup-a" } })
@PageRoute("/dup")
class DupASeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 同 `path` 的两条之二。 */
@Seat(MainSlot, { entry: { entry: "dup-b" } })
@PageRoute("/dup")
class DupBSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** `path` 含 `.`：装配期必须抛。 */
@Seat(MainSlot, { entry: { entry: "dotted" } })
@PageRoute("/v1.2/dotted")
class DottedSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** `path` 不以 `/` 开头：装配期必须抛。 */
@Seat(MainSlot, { entry: { entry: "relative" } })
@PageRoute("relative")
class RelativeSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** `scope` 声明了但 path 没有参数段：装配期必须抛。 */
@Seat(MainSlot, { entry: { entry: "scope-only" } })
@PageRoute("/scope-only", { scope: "session" })
class ScopeWithoutParamSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** `scope` 拼错（不是已知的作用域名）：装配期必须抛。 */
@Seat(MainSlot, { entry: { entry: "bad-scope" } })
@PageRoute("/bad-scope/{id}", {
  // @ts-expect-error scope 必须是已知的作用域名（root / session-maybe / session）
  scope: "sessionn",
})
class BadScopeSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return null;
  }
}

/** 默认装的页面座位。 */
const PAGE_SEATS: readonly ProviderEntry[] = [
  ConversationsSeat,
  ConversationDetailSeat,
  NewConversationSeat,
  SettingsSeat,
];

// 提前路由行的 `Router` 消费方：`inject.optional(Router)` 会把 `RouterDefault` 排到自己之前，于是排在它后面
// 的页面座位的 `@PageRoute` 登记晚于 `RouterDefault.onInit`（真机装配就是这个形状：会话界面里的设置入口行
// 排在页面座位之前）。路由行的收尾行（`provideRouter()` 清单最末）在页面座位都登记完之后重建表再判一次。
@Injectable()
class RouterEarlyConsumer implements OnInit {
  private readonly router = inject.optional(Router);

  onInit(): void {
    void this.router;
  }
}

/**
 * 装配一套 UI 链 + 页面座位 + 路由行（`provideRouter()` 无参，写在座位之后）。
 * @param initial - 初始地址（内存 history 驱动，模拟刷新 / 深链）。
 * @param seats - 页面座位行（缺省用上面那三个）。
 * @param router - 装不装路由行（不装的那条用例传 `false`）。
 * @returns 装配与它的内存 history。
 */
async function mountApp(
  initial: string = "/",
  seats: readonly ProviderEntry[] = PAGE_SEATS,
  router = true,
): Promise<{
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly history: MemoryHistory;
}> {
  const history = memoryHistoryOf(initial);
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      ...provideAbsentScope(),
      ...seats,
      ...(router ? provideMemoryRouter(history) : []),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
  });
  return { app, history };
}

/**
 * 跑一次装配并把它抛出的错误收下来（装配期校验的用例要断言它的文案）。
 * @param seats - 页面座位行。
 * @returns 抛出的值；没抛就是 `undefined`。
 */
async function failureOf(seats: readonly ProviderEntry[]): Promise<unknown> {
  try {
    await mountApp("/", seats);
    return undefined;
  } catch (error) {
    return error;
  }
}

describe("路由行：地址变成界面（`@PageRoute` + `provideRouter()`）", () => {
  test("`/conversations` 让 `main` 选中那一页", async () => {
    const { app } = await mountApp("/conversations");
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBe("conversations");
    expect(app.get(Router).match()?.route.key).toBe("conversations");
    expect(app.get(Router).match()?.params).toEqual({});
  });

  test("页面座位晚于路由行登记（`Router` 消费方把本行提前）：深链不被未匹配回退抹掉，表里有那条地址", async () => {
    const { app, history } = await mountApp("/conversations", [RouterEarlyConsumer, ...PAGE_SEATS]);
    expect(history.location.pathname, "深链保留原地址").toBe("/conversations");
    expect(app.get(Router).match()?.route.key).toBe("conversations");
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBe("conversations");
    expect(app.get(PageRouteTableRef).table.map((spec) => spec.path)).toContain("/conversations");
  });

  test("`/conversations/new` 命中静态那条（不是参数那条）", async () => {
    const { app } = await mountApp("/conversations/new");
    const match = app.get(Router).match();
    expect(match?.route.path).toBe("/conversations/new");
    expect(match?.params).toEqual({});
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBe("conversation.new");
  });

  test("`/conversations/abc` 命中参数那条并解析出参数", async () => {
    const { app } = await mountApp("/conversations/abc");
    const match = app.get(Router).match();
    expect(match?.route.path).toBe("/conversations/{id}");
    expect(match?.params).toEqual({ id: "abc" });
    // 详情页是同一个 Layout 的第二个页面类（各占一个 `main` 键）。
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBe("conversation-detail");
  });

  test("root（`/`）回到当前会话", async () => {
    const { app } = await mountApp();
    expect(app.get(Router).match()?.route.path).toBe("");
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBeNull();
  });

  test("未匹配的地址 `replace` 成 `/`（不留后退项），不再有 404 视图", async () => {
    const { app, history } = await mountApp("/nope");
    expect(history.location.pathname, "未匹配跳主页").toBe("/");
    expect(history.index, "replace 不留后退项").toBe(0);
    expect(app.get(Router).match()?.route.path).toBe("");
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBeNull();
  });

  test("`push` 改地址并驱动 `main` 的选中项；退订后不再通知", async () => {
    const { app, history } = await mountApp("/");
    const router = app.get(Router);
    const seen: Array<string | undefined> = [];
    const off = router.onChange(() => {
      seen.push(router.match()?.route.path);
    });
    router.push("/conversations/new");
    expect(history.location.pathname).toBe("/conversations/new");
    expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBe("conversation.new");
    expect(seen).toEqual(["/conversations/new"]);
    off();
    router.push("/nope");
    expect(seen).toEqual(["/conversations/new"]);
  });

  test("query 键域：按命名空间读写，地址随写回变", async () => {
    const { app, history } = await mountApp("/conversations");
    const router = app.get(Router);
    router.query("right").write("tabs", "a,b");
    expect(router.query("right").read("tabs")).toBe("a,b");
    expect(router.query("right").entries()).toEqual({ tabs: "a,b" });
    expect(history.location.search).toBe("?right.tabs=a%2Cb");
    router.query("right").write("tabs", undefined);
    expect(router.query("right").read("tabs")).toBeUndefined();
    expect(history.location.search).toBe("");
  });

  test("只读表读口 `PageRouteTableRef`：路由行把建好的地址表填进去（含内置 root）", async () => {
    const { app } = await mountApp();
    const table = app.get(PageRouteTableRef).table;
    expect(table.map((spec) => spec.path)).toEqual([
      "",
      "/conversations",
      "/conversations/{id}",
      "/conversations/new",
      "/settings/{section}",
    ]);
  });

  test("`provideRouter()` 无参可装：只叠 feature，出 provider 清单", () => {
    expect(provideRouter().length).toBeGreaterThan(0);
    expect(provideRouter()).toContain(RouterDefault);
  });

  test("不装路由行：`Router` 令牌不存在，地址不被写", async () => {
    const { app, history } = await mountApp("/", PAGE_SEATS, false);
    expect(app.tryGet(Router)).toBeUndefined();
    expect(history.location.pathname).toBe("/");
  });
});

describe("`@PageRoute` 的装配期校验（登记时与建表时）", () => {
  test("`@PageRoute` 只能标在 `main` 位置的座位上：装配起不来并点名座位", async () => {
    const failure = await failureOf([SidePageSeat]);
    expect(messageOf(failure)).toContain("SidePageSeat");
  });

  test("同一个 path 只能有一条 `@PageRoute`：装配起不来并点名那条", async () => {
    const failure = await failureOf([DupASeat, DupBSeat]);
    expect(messageOf(failure)).toContain("/dup");
  });

  test("`@PageRoute` 的 path 不支持 `.`：装配起不来并点名那条", async () => {
    const failure = await failureOf([DottedSeat]);
    expect(messageOf(failure)).toContain("/v1.2/dotted");
  });

  test('`@PageRoute` 的 path 必须以 `/` 开头或为 `""`：装配起不来', async () => {
    const failure = await failureOf([RelativeSeat]);
    expect(messageOf(failure)).toContain("relative");
  });

  test("`scope` 声明了但 path 没有参数段：装配起不来并点名座位", async () => {
    const failure = await failureOf([ScopeWithoutParamSeat]);
    expect(messageOf(failure)).toContain("ScopeWithoutParamSeat");
    expect(messageOf(failure)).toContain("scope");
  });

  test("`scope` 不是已知的作用域名（拼错）：装配起不来并点名座位", async () => {
    const failure = await failureOf([BadScopeSeat]);
    expect(messageOf(failure)).toContain("BadScopeSeat");
    expect(messageOf(failure)).toContain("sessionn");
  });

  test("`subscribeApplied`：每次「地址 → 上游」同步跑完收到 match（含 route 与 params）", async () => {
    const { app } = await mountApp();
    const router = app.get(Router);
    const seen: Array<{ path: string; params: Readonly<Record<string, string>> }> = [];
    const off = router.subscribeApplied((match) => {
      seen.push({ path: match.route.path, params: match.params });
    });
    router.push("/conversations/abc");
    expect(seen).toEqual([{ path: "/conversations/{id}", params: { id: "abc" } }]);
    off();
    router.push("/conversations/new");
    expect(seen, "退订后不再收到").toHaveLength(1);
  });
});
