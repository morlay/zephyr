// 判据：设置页是 zephyr 的页面壳（`main` 的 `settings` 一格），页面上没有 `role="dialog"` /
// `aria-modal` / 遮罩；分节条目换成任意 id 也出现在壳的导航里；上游 `ui-settings-general` 的**内容**贡献
// 一条不丢（字典、通用分节与六组、组里的两条条目、更新徽章、宿主版本变更提示）；`sidebar.settings` 的
// 子位置仍可注册。
//
// 装配：`provideUi(without(LayoutDefault))`（插槽与渲染机制、字典与主题行）+ 设置页座位与分节视图工厂 +
// 内容重放行与子位置声明行；root 位置与它的子位置（`main` / `sidebar` / `shell.overlay`）由本 spec
// 自己注册（生产里是布局壳与侧栏骨架）。两处替身：`remote`（上游 `locale` / `theme` 的 `inject` 名单点了
// 名，本 spec 不读）与 `ClientConnection`（更新徽章读它的 `state`，这里给恒定 `connected`）。
import { bootstrapApplication, Injectable, without } from "@morlay/zephyr";
import {
  ConfigFormsInMemory,
  ClientConnection,
  RemoteAccessClient,
  RemoteClient,
} from "@morlay/zephyr-app/ui";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import {
  Locale,
  Seat,
  SlotSeat,
  SlotsClient as Slots,
  UiRendererClient,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import {
  LayoutDefault,
  RootStandardFallback,
  SettingsPageSeat,
  SettingsSectionSlot,
  SettingsSectionViewRow,
  provideUi,
  registerAtRuntime,
} from "@morlay/zephyr-ui/ui";
import { provideAbsentScope } from "@morlay/zephyr-ui/testing";
import type { PropsRenderSlots } from "@deepseek-ai/dsh-client-ui-slots/client";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { onTestFinished, vi } from "vitest";
import {
  SettingsContentSlots,
  SettingsSidebarSlots,
  upstreamSettingsShell,
} from "../settings-content-slots.ts";
import { SettingsModelsSlots } from "../settings-models-slots.ts";
import { ModelSelectionSlots } from "../model-selection-slots.ts";
import { provideSettingUi } from "../setting-ui.provide.ts";

/** 上游 `locale` / `theme` 的 `inject` 名单里点了 `remote` 的名（本 spec 不读它）。 */
@Injectable({ name: "remote" })
class RemoteStub {}

/** 任意 id 的分节（钉「壳里不写死分节 id」）。 */
@Seat(SettingsSectionSlot, { entry: { id: "weird-section", label: "奇怪的分节", order: 0 } })
class WeirdSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return <div data-role="settings-section" data-section="weird-section" />;
  }
}

/** 一条空占位（声明父 occupant 的那些位置用它：本 spec 不渲染侧栏与 overlay）。 */
function Blank(): null {
  return null;
}

/**
 * root 的替身：声明 `main` / `sidebar` / `shell.overlay` 三个子位置，并渲染 `main` 的 `settings` 一格。
 * @param props - 根位置的 props（子位置的 `renderSlot` 由渲染器给）。
 * @returns `main` 的设置页。
 */
function RootStub(props: PropsRenderSlots<"main">): ReactNode {
  return <div data-shell="">{props.renderSlot("main", {}, { entryKey: "settings" })}</div>;
}

/**
 * 装配设置页。
 * @param path - 初始地址（壳从地址里取分节）。
 * @returns 装配句柄。
 */
async function mount(path: string) {
  window.history.replaceState(null, "", path);
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      RemoteStub,
      ...provideUi(without(LayoutDefault)),
      ...provideAbsentScope(),
      {
        provide: ClientConnection,
        useValue: {
          state: { getSnapshot: () => "connected", subscribe: () => () => {} },
        },
      },
      SettingsSectionViewRow,
      SettingsPageSeat,
      SettingsContentSlots,
      SettingsSidebarSlots,
      WeirdSectionSeat,
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
    window.history.replaceState(null, "", "/");
  });
  const slots = app.get(Slots);
  // root 与侧栏骨架的替身：位置声明（`main` / `sidebar` / `shell.overlay` 与 `sidebar.settings` 等）由它们给。
  registerAtRuntime(
    slots,
    {
      name: "root",
      children: {
        main: { kind: "keyed", scope: "root" },
        sidebar: { kind: "single", scope: "root" },
        "shell.overlay": { kind: "list", scope: "root" },
      },
    },
    RootStub,
  );
  registerAtRuntime(
    slots,
    {
      name: "sidebar",
      children: {
        "sidebar.settings": { kind: "single", scope: "root" },
        "sidebar.toggle.badge": { kind: "single", scope: "root" },
      },
    },
    Blank,
  );
  return { app, slots };
}

describe("设置页换成 zephyr 页面壳", () => {
  test('页面上没有 `role="dialog"` / `aria-modal` / 遮罩；任意 id 的分节出现在导航里', async () => {
    const { slots } = await mount("/settings/weird-section");
    await vi.waitFor(() => {
      expect(slots.entries("main"), "设置页座位要装到 main 的 settings 格").toHaveLength(1);
    });
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(
      view.container.querySelector('[data-role="settings-page"]'),
      "设置页应渲染在 main 里",
    ).not.toBeNull();
    expect(view.container.querySelector('[role="dialog"]'), "不该有 dialog 语义").toBeNull();
    expect(view.container.querySelector("[aria-modal]"), "不该有 aria-modal").toBeNull();
    expect(view.container.querySelector('[data-role="settings-mask"]'), "不该有遮罩").toBeNull();
    const nav = view.container.querySelector('[data-role="settings-nav"]');
    expect(
      nav?.querySelector('[data-section="weird-section"]'),
      "任意 id 的分节要进导航",
    ).not.toBeNull();
    expect(
      nav?.querySelector('[data-section="general"]'),
      "上游通用分节也还在导航里",
    ).not.toBeNull();
  });

  test("上游内容贡献一条不丢：字典可译、通用分节与六组、两条条目、徽章与宿主版本提示", async () => {
    const { app, slots } = await mount("/settings/general");
    // ① 字典：`settings` 命名空间的文案能译出来（译不出来时上游 `locale` 会退化成 key 本身）。
    expect(app.get(Locale).bind("settings")("general.nav")).not.toBe("general.nav");
    // ② 通用分节的六组（本 spec 只判都在场与顺序）。
    await vi.waitFor(() => {
      expect(
        slots.entries("settings.general.group").map((entry) => entry.options.id),
        "六组一条不能少",
      ).toEqual(["general", "display", "interaction", "notifications", "data", "updates"]);
    });
    // ③ 组里的两条条目。
    expect(
      slots.entries("settings.general.group.display.item").map((entry) => entry.options.id),
      "display 组的开发者工具条目",
    ).toContain("developer-tools");
    expect(
      slots.entries("settings.general.group.updates.item").map((entry) => entry.options.id),
      "updates 组的版本条目",
    ).toContain("current-version");
    // ④ 更新徽章与宿主版本变更提示；本 spec 没有桌面桥，所以桌面渠道那两条不在。
    expect(slots.entries("sidebar.toggle.badge"), "侧栏折叠按钮上的更新徽章").toHaveLength(1);
    const overlayIds = slots.entries("shell.overlay").map((entry) => entry.options.id);
    expect(overlayIds, "宿主版本变更提示").toContain("host-release-change");
    expect(overlayIds, "没有桌面桥就不该有桌面渠道 toast").not.toContain("desktop-channel-toast");
    expect(
      slots.entries("settings.general.group.updates.item").map((entry) => entry.options.id),
      "没有桌面桥就不该有桌面渠道条目",
    ).not.toContain("desktop-update-channel");
  });

  test("`sidebar.settings` 的子位置仍被声明，往它们注册的条目能装上", async () => {
    const { slots } = await mount("/settings/general");
    await vi.waitFor(() => {
      expect(slots.spec("settings.section.icon"), "分节图标位置要被声明").not.toBeUndefined();
    });
    registerAtRuntime(slots, { name: "settings.section.icon", id: "weird-icon" }, Blank);
    expect(
      slots.entries("settings.section.icon").map((entry) => entry.options.id),
      "往 settings.section.icon 注册的条目要装上",
    ).toEqual(["weird-icon"]);
  });
});

/** `remote:settings` 关联服务（上游 `ui-settings` 的 inject 名单里有这个名字）。 */
@Injectable({ name: "remote:settings" })
class RemoteSettingsStub {}

/**
 * 两形态的 root 替身：同时渲染 `main` 的 `settings` 格与 `sidebar.settings`（上游形态的 occupant 在后者）。
 * @param props - 根位置的 props（子位置的 `renderSlot` 由渲染器给）。
 * @returns 两格的节点。
 */
interface ShapeRootProps {
  readonly renderSlot: (key: string, owner: object, opts?: { entryKey?: string }) => ReactNode;
}

function ShapeRoot(props: ShapeRootProps): ReactNode {
  return (
    <div data-shell="">
      {props.renderSlot("main", {}, { entryKey: "settings" })}
      {props.renderSlot("sidebar", { wide: true })}
    </div>
  );
}

/**
 * 侧栏骨架的替身：声明 `sidebar.settings` 与 `sidebar.toggle.badge`，并渲染 `sidebar.settings`（上游的
 * `SidebarRoot` 就渲染这两格）。
 * @param props - 侧栏位置的 props（子位置的 `renderSlot` 由渲染器给）。
 * @returns `sidebar.settings` 的节点。
 */
function SidebarStub(props: ShapeRootProps): ReactNode {
  return <>{props.renderSlot("sidebar.settings", { wide: true })}</>;
}

/**
 * 按 `provideSettingUi(...features)` 装一次设置面（两形态共用这一条路径），并渲染出来。
 * @param upstream - true = 上游形态（`upstreamSettingsShell`）；false = zephyr 形态。
 * @returns 渲染结果与装配句柄。
 */
async function mountShape(upstream: boolean) {
  window.history.replaceState(null, "", "/settings/general");
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      RemoteSettingsStub,
      { provide: RemoteClient, useValue: { $host: { isLoopback: false } } },
      {
        provide: RemoteAccessClient,
        useValue: {
          whenAccess: (_action: unknown, callback: () => () => void) => callback(),
        },
      },
      ...provideUi(without(LayoutDefault)),
      ...provideAbsentScope(),
      RootStandardFallback,
      {
        provide: ClientConnection,
        useValue: {
          state: { getSnapshot: () => "connected", subscribe: () => () => {} },
          reconnect: () => {},
        },
      },
      // 模型两行要 `sessions` / `commandUi` / `settingsSchema` 等一大片，与两形态的差异无关：剔掉它们。
      ...provideSettingUi(
        without(SettingsModelsSlots),
        without(ModelSelectionSlots),
        ...(upstream ? [upstreamSettingsShell] : []),
      ),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
    window.history.replaceState(null, "", "/");
  });
  const slots = app.get(Slots);
  registerAtRuntime(
    slots,
    {
      name: "root",
      children: {
        main: { kind: "keyed", scope: "root" },
        sidebar: { kind: "single", scope: "root" },
        "shell.overlay": { kind: "list", scope: "root" },
      },
    },
    ShapeRoot,
  );
  registerAtRuntime(
    slots,
    {
      name: "sidebar",
      children: {
        "sidebar.settings": { kind: "single", scope: "root" },
        "sidebar.toggle.badge": { kind: "single", scope: "root" },
      },
    },
    SidebarStub,
  );
  // `@Seat` / `slots.inject` 等位置声明：给它们一拍。
  await vi.waitFor(() => {
    expect(
      slots.entries("sidebar.settings").length,
      "sidebar.settings 要有 occupant",
    ).toBeGreaterThan(0);
  });
  // 上游 `SettingsRoot` 读文档级标准 props（`useDocumentPortal`）：那是 `UiRendererClient.mount()` 挂载时
  // 发布的（`slots.provideRoot`），RTL 直接 `render()` 拿不到。
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById("root");
  if (container === null) throw new Error("夹具缺 #root");
  const unmount = app.get(UiRendererClient).mount(container);
  onTestFinished(() => {
    unmount();
  });
  return { app, slots, container };
}

/**
 * 点开上游形态的侧栏设置触发按钮：它的 `aria-label` 是 `settings` 字典的 `trigger`（中文是「设置」）。
 * @param view - 渲染结果。
 */
/**
 * 点开上游形态的侧栏设置触发按钮。
 * @param container - 挂载容器。
 */
function openUpstreamEntry(container: HTMLElement): void {
  const trigger = container.querySelector('[data-shell] button[aria-haspopup="dialog"]');
  if (trigger === null) throw new Error("上游形态的侧栏设置触发按钮没有渲出来");
  trigger.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

describe("设置面的两形态", () => {
  test("默认形态（装路由行的装配）：设置是 main 的一页，页面上没有 dialog 语义", async () => {
    const { container } = await mountShape(false);
    await vi.waitFor(() => {
      expect(
        container.querySelector('[data-role="settings-page"]'),
        "设置页渲染在 main 里",
      ).not.toBeNull();
    });
    expect(container.querySelector('[role="dialog"]'), "zephyr 形态不该有 dialog").toBeNull();
    expect(document.body.querySelector("[aria-modal]"), "zephyr 形态不该有 aria-modal").toBeNull();
  });

  test('上游形态（不装路由行的装配，传 `upstreamSettingsShell`）：occupant 是上游 dialog 壳，点入口出现 `role="dialog"` + `aria-modal`', async () => {
    const { container } = await mountShape(true);
    await vi.waitFor(() => {
      expect(container.querySelector("[data-shell]"), "root 要渲染出来").not.toBeNull();
    });
    expect(
      container.querySelector('[data-role="settings-page"]'),
      "上游形态没有 zephyr 设置页",
    ).toBeNull();
    openUpstreamEntry(container);
    await vi.waitFor(() => {
      expect(
        document.body.querySelector('[role="dialog"]'),
        "上游形态点入口应有 dialog",
      ).not.toBeNull();
      expect(
        document.body.querySelector('[aria-modal="true"]'),
        "上游形态的 dialog 带 aria-modal",
      ).not.toBeNull();
    });
  });
});
