// 判据（票 14 / 票 28）：进入一个页面时，路由层并行预取**该页面自身**与它 `slots` 关联位置上会被渲染的
// 条目的 loader；`{ position, param }` 只取条目身份与参数值相同的那一个（`/settings/models` 只拉 models 那一个
// 分节，其它分节不请求）；不带 `param` 的关联取该位置全部已登记条目；`slots` 里没列的位置不拉；
// 写错位置类的关联装配期就报错。
import { bootstrapApplication, type ProviderEntry } from "@morlay/zephyr";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { render, waitFor } from "@testing-library/react";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  PageRoute,
  Seat,
  SlotSeat,
  SlotsClient as Slots,
  messageOf,
  type SeatLoaderModule,
  type SlotsClient,
} from "@morlay/zephyr-ui/contract";
import { SettingsSectionViewRow } from "../index.ts";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { memoryHistoryOf, provideMemoryRouter } from "./support/router-history.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 这一轮各个 loader 被调了几次。 */
const loads = { page: 0, all: 0, plain: 0, models: 0, general: 0 };

/** 模型的正文。 */
function ModelsContent(): ReactNode {
  return <div data-role="models-content">模型分节</div>;
}

/** 通用的正文。 */
function GeneralContent(): ReactNode {
  return <div data-role="general-content">通用分节</div>;
}

/** 设置页自己的组件（loader 解析出来的那一份）。 */
function SettingsPageContent(): ReactNode {
  return <div data-role="settings-page-loaded">设置页</div>;
}

/** 带 loader 的设置页座位：`/settings/{section}` 的 `slots` 关联带 `param`（只拉命中的分节）。 */
@Seat(MainSlot, { entry: { entry: "settings" } })
@PageRoute("/settings/{section}", { slots: [{ position: SettingsSectionSlot, param: "section" }] })
class LazySettingsPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }

  protected override seatLoader(): Promise<SeatLoaderModule> {
    loads.page += 1;
    return Promise.resolve({ default: SettingsPageContent });
  }
}

/** 带 loader 的页面：`slots` 关联是**位置类**（不带 `param`，取该位置全部已登记条目）。 */
@Seat(MainSlot, { entry: { entry: "settings-all" } })
@PageRoute("/settings-all/{section}", { slots: [SettingsSectionSlot] })
class LazySettingsAllPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }

  protected override seatLoader(): Promise<SeatLoaderModule> {
    loads.all += 1;
    return Promise.resolve({ default: SettingsPageContent });
  }
}

/** 带 loader 的页面：没有 `slots` 关联（不拉任何位置）。 */
@Seat(MainSlot, { entry: { entry: "plain-page" } })
@PageRoute("/plain/{section}")
class LazyPlainPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }

  protected override seatLoader(): Promise<SeatLoaderModule> {
    loads.plain += 1;
    return Promise.resolve({ default: SettingsPageContent });
  }
}

/** 带 loader 的 models 分节。 */
@Seat(SettingsSectionSlot, { entry: { id: "models", label: "模型", order: 0 } })
class LazyModelsSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(): ReactNode {
    return <div data-role="models-content">模型分节</div>;
  }

  protected override seatLoader(): Promise<SeatLoaderModule> {
    loads.models += 1;
    return Promise.resolve({ default: ModelsContent });
  }
}

/** 带 loader 的 general 分节。 */
@Seat(SettingsSectionSlot, { entry: { id: "general", label: "通用", order: 1 } })
class LazyGeneralSectionSeat extends SlotSeat<typeof SettingsSectionSlot> {
  override renderSeat(): ReactNode {
    return <div data-role="general-content">通用分节</div>;
  }

  protected override seatLoader(): Promise<SeatLoaderModule> {
    loads.general += 1;
    return Promise.resolve({ default: GeneralContent });
  }
}

/** 一个不是位置类的类（写错关联时装配期必须报错）。 */
class NotASlotPosition {}

/** `slots` 关联写了个不是位置类的东西。 */
@Seat(MainSlot, { entry: { entry: "bad-slots" } })
@PageRoute("/bad/{id}", { slots: [NotASlotPosition] })
class BadSlotsSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }
}

/** 默认装的页面座位。 */
const PAGE_SEATS: readonly ProviderEntry[] = [
  LazySettingsPageSeat,
  LazySettingsAllPageSeat,
  LazyPlainPageSeat,
];

/** 一次装配的结果。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly slots: SlotsClient;
}

/**
 * 装配一套 UI 链 + 设置分节视图行 + 分节座位 + 页面座位 + 路由行。
 * @param initial - 初始地址（内存 history 驱动，模拟刷新 / 深链）。
 * @param seats - 页面座位行（缺省用上面那三个）。
 * @returns 装配与 `slots`。
 */
async function mountApp(
  initial: string,
  seats: readonly ProviderEntry[] = PAGE_SEATS,
): Promise<Mounted> {
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      ...provideAbsentScope(),
      SettingsSectionViewRow,
      LazyModelsSectionSeat,
      LazyGeneralSectionSeat,
      ...seats,
      ...provideMemoryRouter(memoryHistoryOf(initial)),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(async () => {
    await app.dispose();
  });
  return { app, slots: app.get(Slots) };
}

/**
 * 跑一次装配并把它抛出的错误收下来。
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

describe("路由预取与 slots 关联", () => {
  test("进入 `/settings/models`：只请求页面自身与命中的 models 分节（general 不请求）", async () => {
    loads.page = 0;
    loads.models = 0;
    loads.general = 0;
    await mountApp("/settings/models");
    expect(loads.page, "页面自身的 loader 要发起").toBe(1);
    expect(loads.models, "命中的分节要请求").toBe(1);
    expect(loads.general, "没命中的分节不请求").toBe(0);
  });

  test("渲染该分节时不重复请求（预取与加载壳共用一次）", async () => {
    loads.page = 0;
    loads.models = 0;
    loads.general = 0;
    const { slots } = await mountApp("/settings/models");
    const view = render(<>{slots.renderSlot("root", {})}</>);
    await waitFor(() => {
      expect(view.container.querySelector('[data-role="settings-page-loaded"]')).not.toBeNull();
    });
    expect(loads.page).toBe(1);
    expect(loads.models).toBe(1);
    expect(loads.general).toBe(0);
    view.unmount();
  });

  test("位置类关联（不带 param）：预取该位置的全部已登记条目", async () => {
    loads.all = 0;
    loads.models = 0;
    loads.general = 0;
    await mountApp("/settings-all/models", [LazySettingsAllPageSeat]);
    expect(loads.all).toBe(1);
    expect(loads.models).toBe(1);
    expect(loads.general).toBe(1);
  });

  test("slots 里没列的位置不拉（不传递）", async () => {
    loads.plain = 0;
    loads.models = 0;
    loads.general = 0;
    await mountApp("/plain/models", [LazyPlainPageSeat]);
    expect(loads.plain, "页面自身的 loader 照常预取").toBe(1);
    expect(loads.models, "没列在 slots 里的位置不预取").toBe(0);
    expect(loads.general).toBe(0);
  });

  test("写错位置类的关联：装配期明确报错", async () => {
    const failure = await failureOf([BadSlotsSeat]);
    expect(messageOf(failure)).toContain("@Slot");
  });
});
