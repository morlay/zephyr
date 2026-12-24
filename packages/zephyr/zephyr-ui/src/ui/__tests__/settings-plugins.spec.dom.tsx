// 判据：设置页左列 = 分节入口项（通用设置 / 模型 …）+ 插件分组（内置 / 连接器），单列；
// `/settings/plugin:list` 打开后内置组读 `plugins.item` 的条目（带插图），未选中给空态（插图 + 文案）；
// 选中条目走地址（`plugin:<条目 id>` / `plugin:<分组 id>:<条目 id>`），点入口项走 `/settings/<分节 id>`；
// 搜索框按名字过滤内置与分组条目。
import {
  bootstrapApplication,
  inject,
  Injectable,
  type OnDispose,
  type OnInit,
  type ProviderEntry,
} from "@morlay/zephyr";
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
import { SettingsPageSeat, SettingsSectionViewRow } from "../index.ts";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { registerAtRuntime, type SlotsRuntimeFace } from "../slot-registration.ts";
import { PLUGINS_ITEM_KEY } from "../settings/plugins/plugins-defaults.ts";
import { PluginsExtraGroups, type PluginsExtraGroup } from "../settings/plugins/plugins-groups.ts";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 测试用的内置配置卡片：`summary` 一行说明、`page` 是它自己的表单。 */
function TestCard({ view }: { readonly view?: "summary" | "page" }): ReactNode {
  return view === "page" ? <div data-role="card-page">卡片表单</div> : <span>卡片说明</span>;
}

/** 往 `plugins.item` 注册一张测试卡片（位置由布局那一条声明）。 */
@Injectable()
class TestCardRow implements OnInit, OnDispose {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  private dispose: (() => void) | undefined;

  onInit(): void {
    this.dispose = this.slots.inject(PLUGINS_ITEM_KEY, () =>
      registerAtRuntime(
        this.slots,
        { name: PLUGINS_ITEM_KEY, id: "test-card", order: 1, label: () => "测试卡片" },
        TestCard,
      ),
    );
  }

  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }
}

/** 一个普通分节（`general`）：左列最上方的入口项，点开后右侧是它自己的内容。 */
@Seat(SettingsSectionSlot, { entry: { id: "general", label: "通用设置", order: 0 } })
class GeneralSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return (
      <div data-role="settings-section" data-section="general">
        通用设置分节
      </div>
    );
  }
}

/** 模型分节：入口项带数据图标（与通用设置的齿轮不同）。 */
@Seat(SettingsSectionSlot, { entry: { id: "models", label: "模型", order: 1 } })
class ModelsSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(_props: SlotSeatProps<typeof SettingsSectionSlot>): ReactNode {
    return (
      <div data-role="settings-section" data-section="models">
        模型分节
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
 * 装配一套 UI 链 + 设置页 + 一个分节入口项 + 一张测试卡片。
 * @param initial - 初始地址。
 * @returns 装配、`slots`、`Router` 与内存 history。
 */
async function mountApp(initial: string, extra: readonly ProviderEntry[] = []): Promise<Mounted> {
  const history = memoryHistoryOf(initial);
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      ...provideAbsentScope(),
      SettingsSectionViewRow,
      GeneralSectionSeat,
      ModelsSectionSeat,
      TestCardRow,
      ...extra,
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

describe("设置页左列（入口项 + 插件分组）", () => {
  test("`/settings/plugin:list`：入口项在「内置」上方；内置组列条目（带插图）；未选中给空态", async () => {
    const { slots } = await mountApp("/settings/plugin:list");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(view.container.querySelector('[data-role="settings-page"]')).not.toBeNull();
    const nav = view.container.querySelector('[data-role="settings-nav"]')?.innerHTML ?? "";
    expect(nav.indexOf('data-section-role="general"'), "入口项在「内置」组上方").toBeLessThan(
      nav.indexOf('data-group="builtin"'),
    );
    const entry = view.container.querySelector('[data-plugin-role="test-card"]');
    expect(entry?.textContent).toContain("测试卡片");
    expect(entry?.querySelector('[data-role="plugins-entry-artwork"]')).not.toBeNull();
    const empty = view.container.querySelector('[data-role="plugins-empty"]');
    expect(empty?.textContent).toContain("Manage and configure your plugins");
    expect(view.container.querySelector('[data-role="plugins-empty-artwork"]')).not.toBeNull();
    view.unmount();
  });

  test("点条目后地址变成 `plugin:<条目 id>`，右侧渲染它的 `view: 'page'`", async () => {
    const { slots, history } = await mountApp("/settings/plugin:list");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const entry = view.container.querySelector('[data-plugin-role="test-card"]');
    expect(entry).not.toBeNull();
    if (entry !== null) fireEvent.click(entry);
    expect(history.location.pathname).toBe("/settings/plugin:test-card");
    const page = view.container.querySelector('[data-role="card-page"]');
    expect(page?.textContent).toBe("卡片表单");
    view.unmount();
  });

  test("直达 `plugin:<条目 id>`：打开就选中该条目", async () => {
    const { slots } = await mountApp("/settings/plugin:test-card");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(view.container.querySelector('[data-role="card-page"]')?.textContent).toBe("卡片表单");
    expect(
      view.container.querySelector('[data-plugin-role="test-card"]')?.getAttribute("aria-current"),
    ).toBe("true");
    view.unmount();
  });

  test("上层追加的分组（连接器）：条目、详情与标题动作都走地址", async () => {
    let selectedAction: string | undefined;
    const groupEntries = [{ id: "github", label: "github", enabled: true }];
    const group: PluginsExtraGroup = {
      id: "connectors",
      label: "连接器",
      entries: () => groupEntries,
      subscribe: () => () => {},
      renderDetail: (entryId) => <div data-role="group-detail">{entryId}</div>,
      renderAction: (onSelect) => (
        <button
          type="button"
          data-role="group-action"
          onClick={() => {
            selectedAction = "clicked";
            onSelect("__new__");
          }}
        >
          +
        </button>
      ),
    };
    const extra = [{ provide: PluginsExtraGroups, useFactory: () => ({ groups: () => [group] }) }];
    const { slots, history } = await mountApp("/settings/plugin:list", extra);
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const entry = view.container.querySelector('[data-plugin-role="connectors:github"]');
    expect(entry?.textContent).toContain("github");
    if (entry !== null) fireEvent.click(entry);
    expect(history.location.pathname).toBe("/settings/plugin:connectors:github");
    expect(view.container.querySelector('[data-role="group-detail"]')?.textContent).toBe("github");
    const action = view.container.querySelector('[data-role="group-action"]');
    expect(action).not.toBeNull();
    if (action !== null) fireEvent.click(action);
    expect(selectedAction).toBe("clicked");
    expect(history.location.pathname).toBe("/settings/plugin:connectors:__new__");
    expect(view.container.querySelector('[data-role="group-detail"]')?.textContent).toBe("__new__");
    view.unmount();
  });

  test("点入口项走 `/settings/<分节 id>`：右侧渲染分节视图，入口项高亮", async () => {
    const { slots, history } = await mountApp("/settings/plugin:list");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const entry = view.container.querySelector('[data-section-role="general"]');
    expect(entry).not.toBeNull();
    if (entry !== null) fireEvent.click(entry);
    expect(history.location.pathname).toBe("/settings/general");
    expect(view.container.querySelector('[data-role="settings-section"]')?.textContent).toContain(
      "通用设置分节",
    );
    expect(
      view.container.querySelector('[data-section-role="general"]')?.getAttribute("aria-current"),
    ).toBe("true");
    view.unmount();
  });

  test("入口项各配一个插图（与内置条目同尺寸的彩色 artwork）", async () => {
    const { slots } = await mountApp("/settings/plugin:list");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    for (const role of ["general", "models"]) {
      const artwork = view.container.querySelector(`[data-section-role="${role}"] svg`);
      expect(artwork, `${role} 入口项要带插图`).not.toBeNull();
      expect(artwork?.getAttribute("width"), "插图与内置条目同尺寸（22px）").toBe("22");
    }
    view.unmount();
  });

  test("搜索框按名字过滤条目", async () => {
    const { slots } = await mountApp("/settings/plugin:list");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    const search = view.container.querySelector('[data-role="plugins-search"]');
    expect(search).not.toBeNull();
    if (search !== null) fireEvent.change(search, { target: { value: "不存在" } });
    expect(view.container.querySelector('[data-plugin-role="test-card"]')).toBeNull();
    if (search !== null) fireEvent.change(search, { target: { value: "测试" } });
    expect(view.container.querySelector('[data-plugin-role="test-card"]')).not.toBeNull();
    view.unmount();
  });
});
