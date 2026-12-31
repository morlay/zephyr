// 判据：会话头部按上游原版的结构与类名渲染（`.titleRow` / `.titleCluster` / `.crumbs` / `.headerActions` /
// `.headerUtilities` / `.headerCorner` / `.tabs` + `data-conversation-tabs`）——上游外壳 `<header className={css.header}>`
// 按「有没有 `.tabs`」与 `data-conversation-tabs` 定高与折行，那两条对不上布局就错。
// 标题进 `.crumbs`；四个 `renderSlot`（lineage / actions / utilities / corner）在原版对应位置；
// 视图 tab 行走 zephyr-ui 的 `Tabs`（`data-role=tabs/tablist/tab`、`aria-selected` 由控件铺、点另一格调
// `goView(tabId, 当前会话 id)`）；`hideChrome` 时不渲标题与 tabs（只留角位）。
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import type { ReactNode } from "react";
import css from "@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css";
import { SessionHeaderArea } from "../conversation/conversation-session-header.seat.tsx";
import { type ViewTabKey, VIEW_TAB_LOCALES } from "../conversation/view-tab.locales.ts";

/** 视图 tab 的两条（`chat` / `trajectory`）：`chat` 的条目 label 照上游（「对话」），本仓字典把它覆盖成「会话」。 */
const TABS = [
  { id: "chat", label: "对话" },
  { id: "trajectory", label: "轨迹" },
] as const;

/** 本仓视图 tab 字典的翻译座替身（真字典的 zh）。 */
function tabTranslate(key: ViewTabKey): string {
  return VIEW_TAB_LOCALES.zh[key];
}

/** 一次渲染的句柄：容器、`goView` 的调用记录与 `renderSlot` 收到的键。 */
interface Rendered {
  readonly container: HTMLElement;
  readonly calls: readonly { readonly viewId: string; readonly sessionId: string | undefined }[];
  readonly slots: readonly string[];
  readonly unmount: () => void;
}

/**
 * 渲染会话头部（平铺 props 手写：渲染器给的那些 seats 的替身）。
 * @param options - 是否 `hideChrome`（空白会话）与是不是有选中的视图。
 * @returns 渲染句柄。
 */
function renderHeader(
  options: { readonly hideChrome?: boolean; readonly storeView?: string | null } = {},
): Rendered {
  const calls: { readonly viewId: string; readonly sessionId: string | undefined }[] = [];
  const slots: string[] = [];
  const props = {
    renderSlot: (key: string): ReactNode => {
      slots.push(key);
      return <span data-slot-probe={key} />;
    },
    useStore: <S,>(selector: (state: { view: string | null }) => S): S =>
      selector({ view: options.storeView ?? null }),
    useConversationViews: <S,>(selector: (tabs: readonly (typeof TABS)[number][]) => S): S =>
      selector([...TABS]),
    useSession: <S,>(selector: (session: { readonly sessionId: string }) => S): S =>
      selector({ sessionId: "s-1" }),
    useSessions: <S,>(
      selector: (list: {
        readonly byId: Readonly<Record<string, { readonly displayTitle?: string } | undefined>>;
      }) => S,
    ): S => selector({ byId: { "s-1": { displayTitle: "会话一" } } }),
    ...(options.hideChrome === undefined ? {} : { hideChrome: options.hideChrome }),
    goView: (viewId: string, sessionId: string | undefined): void => {
      calls.push({ viewId, sessionId });
    },
    t: tabTranslate,
  };
  const view = render(<SessionHeaderArea {...props} />);
  return {
    container: view.container,
    calls,
    slots,
    unmount: () => {
      view.unmount();
    },
  };
}

describe("会话头部（按上游原版布局与类名）", () => {
  test("标题进 `.crumbs`，四个 `renderSlot` 在原版对应位置（`corner` 带 `data-conversation-header-corner`）", () => {
    const { container, slots, unmount } = renderHeader();
    const titleRow = container.querySelector(`.${css.titleRow}`);
    expect(titleRow, "标题行要套 `.titleRow`（上游 grid 的第二列）").not.toBeNull();
    const crumbs = titleRow?.querySelector(`.${css.crumbs}`);
    expect(crumbs?.textContent, "标题在 `.crumbs` 里").toContain("会话一");
    expect(
      titleRow
        ?.querySelector(`.${css.titleCluster} .${css.headerActions} [data-slot-probe]`)
        ?.getAttribute("data-slot-probe"),
      "actions 在 `.titleCluster` 的 `.headerActions` 里",
    ).toBe("conversation.session.header.actions");
    expect(
      titleRow
        ?.querySelector(`.${css.headerUtilities} [data-slot-probe]`)
        ?.getAttribute("data-slot-probe"),
      "utilities 在 `.headerUtilities` 里",
    ).toBe("conversation.session.header.utilities");
    expect(
      titleRow
        ?.querySelector(`.${css.headerCorner}[data-conversation-header-corner] [data-slot-probe]`)
        ?.getAttribute("data-slot-probe"),
      "corner 在 `.headerCorner`（带 `data-conversation-header-corner`）里",
    ).toBe("conversation.session.header.corner");
    expect(slots, "四个槽位都渲了（lineage 保留在原版位置，没有注册者时为空）").toEqual([
      "conversation.session.header.lineage",
      "conversation.session.header.actions",
      "conversation.session.header.utilities",
      "conversation.session.header.corner",
    ]);
    unmount();
  });

  test("视图 tab 行走 zephyr-ui 的 `Tabs`：外层 `.tabs` + `data-conversation-tabs`，`aria-selected` 唯一，点另一项调 goView", () => {
    const { container, calls, unmount } = renderHeader();
    const strip = container.querySelector(`.${css.tabs}`);
    expect(strip, "tab 行要套 `.tabs`（上游按它定高）").not.toBeNull();
    expect(
      strip?.hasAttribute("data-conversation-tabs"),
      "外层带 `data-conversation-tabs`（上游 header 的折行钩子）",
    ).toBe(true);
    expect(strip?.querySelector('[data-role="tabs"]'), "tab 行是控件 `Tabs`").not.toBeNull();
    expect(
      strip?.querySelector(`.${css.viewTabs}[data-role="tabs"]`),
      "控件根节点带上游的 `.viewTabs`（与上游同一份收缩与折行）",
    ).not.toBeNull();
    expect(
      strip?.querySelector('[data-role="tablist"][role="tablist"]'),
      "`role=tablist` 由控件给（带 `data-role=tablist`）",
    ).not.toBeNull();
    const tabs = [...container.querySelectorAll('[role="tab"]')];
    expect(tabs, "两格 tab").toHaveLength(2);
    expect(
      tabs.map((tab) => tab.getAttribute("data-role")),
      "每格都带 `data-role=tab`（控件给的标记）",
    ).toEqual(["tab", "tab"]);
    expect(
      tabs.map((tab) => tab.textContent),
      "tab 文案按视图清单的顺序；`chat` 取本仓字典（「会话」），`trajectory` 回退条目 label",
    ).toEqual(["会话", "轨迹"]);
    expect(
      tabs.map((tab) => tab.getAttribute("aria-selected")),
      "默认视图是 chat：`aria-selected` 唯一",
    ).toEqual(["true", "false"]);
    if (tabs[1] !== undefined) fireEvent.click(tabs[1]);
    expect(calls, "点击走 `goView(tabId, 当前会话 id)`").toEqual([
      { viewId: "trajectory", sessionId: "s-1" },
    ]);
    unmount();
  });

  // 当前视图读「地址同步后的 `store.view`」（`ConversationShellStore` 订 `Router.subscribeApplied` 写它；
  // 与视图区的 `only` 同一份）：`store.view` 是 `trajectory` 时「轨迹」`aria-selected` 为真；`null` 回默认视图。
  test("`aria-selected` 跟同步后的 `store.view`（与视图区的 `only` 同一份）", () => {
    const onTrajectory = renderHeader({ storeView: "trajectory" });
    const tabs = [...onTrajectory.container.querySelectorAll('[role="tab"]')];
    expect(tabs[0]?.getAttribute("aria-selected"), "store.view 是 trajectory：会话未选中").toBe(
      "false",
    );
    expect(tabs[1]?.getAttribute("aria-selected"), "store.view 是 trajectory：轨迹选中").toBe(
      "true",
    );
    onTrajectory.unmount();

    const onDefault = renderHeader({});
    const defaultTabs = [...onDefault.container.querySelectorAll('[role="tab"]')];
    expect(defaultTabs[0]?.getAttribute("aria-selected"), "store.view 为 null：回默认视图").toBe(
      "true",
    );
    expect(defaultTabs[1]?.getAttribute("aria-selected")).toBe("false");
    onDefault.unmount();
  });

  test("`hideChrome`（空白会话）：不渲标题与 tabs，只留 `.headerCorner`", () => {
    const { container, unmount } = renderHeader({ hideChrome: true });
    expect(container.querySelector(`.${css.crumbs}`), "空白会话不渲标题").toBeNull();
    expect(
      container.querySelector("[data-conversation-tabs]"),
      "空白会话不渲 tab 行（上游 header 因此回到 min-height 0）",
    ).toBeNull();
    expect(
      container.querySelector(`.${css.headerCorner}[data-conversation-header-corner]`),
      "角位仍在",
    ).not.toBeNull();
    unmount();
  });
});
