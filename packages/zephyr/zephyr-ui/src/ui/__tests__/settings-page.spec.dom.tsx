// 判据（票 12 / 票 22）：设置是 `main` 的一页（`/settings/{domain}`）——壳里没有 `aria-modal`、没有遮罩、
// 没有关闭按钮；分节导航读 `settings.section` 位置的条目（换成任意 id 壳跟着变）；`/settings` 缺分节
// 落到按 `order` 排的第一个分节（与 `defaultSettingsSection` 同一口径）；未注册分节保留地址并渲染错误态；
// 点分节导航走 `Router` 契约（保留 query、新增后退项）。
// 地址驱动是内存 history（票 54：不靠 `window.history` / `popstate`）。
import { bootstrapApplication, type ProviderEntry } from "@morlay/zephyr";
import type { MemoryHistory } from "history";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { fireEvent, render } from "@testing-library/react";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  Router,
  Seat,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
  type SlotsClient,
} from "@morlay/zephyr-ui/contract";
import { SettingsPageSeat, SettingsSectionViewRow, defaultSettingsSection } from "../index.ts";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 第一个分节（导航里排最前）。 */
@Seat(SettingsSectionSlot, { entry: { id: "models", label: "模型", order: 0 } })
class ModelsSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return (
      <div data-role="settings-section" data-section="models">
        模型分节
      </div>
    );
  }
}

/** 第二个分节。 */
@Seat(SettingsSectionSlot, { entry: { id: "general", label: "通用", order: 1 } })
class GeneralSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return (
      <div data-role="settings-section" data-section="general">
        通用分节
      </div>
    );
  }
}

/** 任意 id 的分节（钉「壳里不写死分节 id」）。 */
@Seat(SettingsSectionSlot, { entry: { id: "weird-section", label: "奇怪的分节", order: 2 } })
class WeirdSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return (
      <div data-role="settings-section" data-section="weird-section">
        奇怪
      </div>
    );
  }
}

/** 登记序在前、但 `order` 更大（排在后面）的分节。 */
@Seat(SettingsSectionSlot, { entry: { id: "late-by-order", label: "排后", order: 9 } })
class LateByOrderSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return (
      <div data-role="settings-section" data-section="late-by-order">
        排后
      </div>
    );
  }
}

/** 登记序在后、但 `order` 最小（应当成为第一个分节）的分节。 */
@Seat(SettingsSectionSlot, { entry: { id: "first-by-order", label: "排前", order: -5 } })
class FirstByOrderSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return (
      <div data-role="settings-section" data-section="first-by-order">
        排前
      </div>
    );
  }
}

/** 一次装配的结果。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly slots: SlotsClient;
  readonly router: Router;
  readonly history: MemoryHistory;
}

/**
 * 装配一套 UI 链 + 设置页 + 路由行。
 * @param initial - 初始地址（内存 history 驱动，模拟刷新 / 深链）。
 * @param sections - 分节座位行。
 * @returns 装配、`slots`、`Router` 与内存 history。
 */
async function mountApp(
  initial: string = "/",
  sections: readonly ProviderEntry[] = [ModelsSectionSeat, GeneralSectionSeat, WeirdSectionSeat],
): Promise<Mounted> {
  const history = memoryHistoryOf(initial);
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      ...provideAbsentScope(),
      SettingsSectionViewRow,
      ...sections,
      SettingsPageSeat,
      ...provideMemoryRouter(history),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
  });
  return { app, slots: app.get(Slots), router: app.get(Router), history };
}

describe("设置是 main 的一页（`/settings/{domain}`）", () => {
  test('壳里没有 `aria-modal` / `role="dialog"` / 遮罩；分节内容照常渲染', async () => {
    const { slots } = await mountApp("/settings/models");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const page = view.container.querySelector('[data-role="settings-page"]');
    expect(page, "设置页应渲染在 main 里").not.toBeNull();
    expect(view.container.querySelector("[aria-modal]")).toBeNull();
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    expect(view.container.querySelector('[data-role="settings-mask"]')).toBeNull();
    expect(view.container.querySelector('[data-role="settings-nav"]')).not.toBeNull();
    expect(view.container.querySelector('[data-section-role="models"]')).not.toBeNull();
    expect(
      view.container.querySelector('[data-role="settings-section"]')?.getAttribute("data-section"),
    ).toBe("models");
    view.unmount();
  });

  test("分节条目换成任意 id 时壳跟着变（壳里不写死分节 id）", async () => {
    const { slots } = await mountApp("/settings/models", [WeirdSectionSeat]);
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const nav = view.container.querySelector('[data-role="settings-nav"]');
    expect(nav?.textContent).toContain("奇怪的分节");
    expect(view.container.querySelector('[data-section-role="weird-section"]')).not.toBeNull();
    expect(view.container.querySelector('[data-section-role="models"]')).toBeNull();
    view.unmount();
  });

  test("`/settings` 缺分节落到按 `order` 排的第一个分节（与分节读口同一口径）", async () => {
    const { slots, history } = await mountApp("/settings", [
      ModelsSectionSeat,
      LateByOrderSectionSeat,
      FirstByOrderSectionSeat,
    ]);
    expect(defaultSettingsSection(slots), "分节读口按 order 排").toBe("first-by-order");
    expect(history.location.pathname, "规范化与分节读口同一个").toBe("/settings/first-by-order");
  });

  test("未注册的分节保留地址并渲染错误态", async () => {
    const { slots, history } = await mountApp("/settings/not-a-section");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(view.container.querySelector('[data-role="settings-section-error"]')).not.toBeNull();
    expect(view.container.querySelector('[data-role="settings-section"]')).toBeNull();
    expect(history.location.pathname, "不静默改地址").toBe("/settings/not-a-section");
    view.unmount();
  });

  test("`/settings/models` 刷新后停在 models 分节（两次装配同一结果）", async () => {
    const first = await mountApp("/settings/models");
    const view = render(<>{first.slots.renderSlot("root", {})}</>);
    expect(
      view.container.querySelector('[data-role="settings-section"]')?.getAttribute("data-section"),
    ).toBe("models");
    expect(first.history.location.pathname).toBe("/settings/models");
    view.unmount();
    await first.app.dispose();

    const second = await mountApp("/settings/models");
    const view2 = render(<>{second.slots.renderSlot("root", {})}</>);
    expect(
      view2.container.querySelector('[data-role="settings-section"]')?.getAttribute("data-section"),
    ).toBe("models");
    expect(second.history.location.pathname).toBe("/settings/models");
    view2.unmount();
  });

  test("点分节导航走 `Router`：地址换成那一节、query 保留、后退项 +1", async () => {
    const { slots, router, history } = await mountApp("/settings/models?probe=1");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const before = history.index;
    const general = view.container.querySelector(
      '[data-role="settings-nav"] [data-section-role="general"]',
    );
    expect(general).not.toBeNull();
    if (general !== null) fireEvent.click(general);
    expect(history.location.pathname).toBe("/settings/general");
    expect(new URLSearchParams(history.location.search).get("probe"), "query 不被丢掉").toBe("1");
    expect(router.match()?.params).toEqual({ domain: "general" });
    expect(history.index, "用户动作导航新增后退项").toBe(before + 1);
    view.unmount();
  });

  test("`plugin:*` 域是插件详情：不报未注册分节，右侧给空态（入口项没有高亮）", async () => {
    const { slots } = await mountApp("/settings/plugin:web-search");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(view.container.querySelector('[data-role="settings-section-error"]')).toBeNull();
    expect(view.container.querySelector('[data-role="plugins-empty"]')).not.toBeNull();
    expect(view.container.querySelector('[data-section-role][aria-current="true"]')).toBeNull();
    view.unmount();
  });
});
