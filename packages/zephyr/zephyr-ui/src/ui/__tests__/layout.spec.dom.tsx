/**
 * 判据（票 10）：`Layout` 契约面由本包的 `LayoutDefault` 提供（不再经 `fromCordis` 代理上游 `ui-layout` 插件），
 * 六个成员的行为与上游一致：未注册的 `main` 键 `selectPanel` 抛并保留原选中、`null` 是当前会话、
 * 栏宽读写在 `dsh.layout.widths`（键名与值形状同上游）、`panelInfo` 是 `HostObservable`、
 * `beginNavigation` 使前一次 pending 失效。
 *
 * 外观是否与上游一致是**人工判据**：浏览器里对着上游布局壳看一遍（栅格、拖拽手柄、抽屉、右栏轨道）。
 */
import type { MainPanelId } from "@deepseek-ai/dsh-client-ui-layout/client";
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { act, render } from "@testing-library/react";
import { onTestFinished } from "vitest";
import {
  LayoutClient,
  Seat,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { LayoutDefault } from "../layout.service.ts";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { MainSlot, SidebarSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/**
 * 把一个字符串收窄成 `main` 键（品牌只是类型层防混用标记，运行期就是同一个字符串）。
 * @param value - 用例里的字面量。
 * @returns 同一个字符串，类型上是 `MainPanelId`。
 */
function isMainPanelId(value: string): value is MainPanelId {
  return value !== "";
}

/**
 * 把一个字面量当 `main` 键用。
 * @param value - 用例里的字面量。
 * @returns 同一个字符串，类型上是 `MainPanelId`。
 */
function mainPanelIdOf(value: string): MainPanelId {
  if (!isMainPanelId(value)) throw new Error("main 键不能为空");
  return value;
}

/** 一个 `main` 条目：`selectPanel` 认已注册的键。 */
@Seat(MainSlot, { entry: { entry: "conversations" } })
class ConversationsPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): null {
    return null;
  }
}

/** 左栏座位：把 owner props 里的渲染宽度记在自己身上（每轮装配一个新实例，不共享模块级状态）。 */
@Seat(SidebarSlot)
class ProbeSidebarSeat extends SlotSeat<typeof SidebarSlot> {
  /** 最近一次渲染收到的左栏宽（栏宽偏好的可观察面）。 */
  lastWidth: number | undefined;

  override renderSeat(props: SlotSeatProps<typeof SidebarSlot>): null {
    this.lastWidth = props.width;
    return null;
  }
}

/** 装配：`provideUi()` 的默认清单（含 `LayoutDefault`）+ 最小替身 + 两格样本座位。 */
async function mountLayout(): Promise<Awaited<ReturnType<typeof bootstrapApplication>>> {
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsStub,
      RemoteStub,
      ...provideUi(),
      RootStandardFallback,
      ...provideAbsentScope(),
      ConversationsPageSeat,
      ProbeSidebarSeat,
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose());
  return app;
}

describe("布局壳与它的 store（`Layout` 契约面）", () => {
  test("`Layout` 契约由我们那一行提供（契约面与实现类是同一个实例，不是上游插件的代理）", async () => {
    const app = await mountLayout();
    expect(app.get(LayoutClient)).toBe(app.get(LayoutDefault));
  });

  test("`selectPanel`：未注册的 `main` 键抛并保留原选中，`null` 回到当前会话", async () => {
    const app = await mountLayout();
    const layout = app.get(LayoutClient);
    expect(layout.panelInfo.getSnapshot().activePanelId).toBeNull();

    layout.selectPanel(mainPanelIdOf("conversations"));
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("conversations");

    expect(() => layout.selectPanel(mainPanelIdOf("not-registered"))).toThrow();
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe("conversations");

    layout.selectPanel(null);
    expect(layout.panelInfo.getSnapshot().activePanelId).toBeNull();
  });

  test("`panelInfo` 是 `HostObservable`：订阅随选中项变化，退订后不再通知", async () => {
    const app = await mountLayout();
    const layout = app.get(LayoutClient);
    const seen: Array<string | null> = [];
    const off = layout.panelInfo.subscribe(() => {
      seen.push(layout.panelInfo.getSnapshot().activePanelId);
    });
    layout.selectPanel(mainPanelIdOf("conversations"));
    layout.selectPanel(null);
    off();
    layout.selectPanel(mainPanelIdOf("conversations"));
    expect(seen).toEqual(["conversations", null]);
  });

  test("`beginNavigation` 使前一次 pending 失效", async () => {
    const app = await mountLayout();
    const layout = app.get(LayoutClient);
    const first = layout.beginNavigation();
    expect(first.aborted).toBe(false);
    const second = layout.beginNavigation();
    expect(first.aborted).toBe(true);
    expect(second.aborted).toBe(false);
    layout.closeRightbar();
    expect(second.aborted).toBe(false);
  });

  test("栏宽读写在 `dsh.layout.widths`：装配时回填，改宽后写回", async () => {
    localStorage.setItem("dsh.layout.widths", JSON.stringify({ sidebar: 360, rightbar: 420 }));
    const app = await mountLayout();
    const slots = app.get(Slots);
    const sidebar = app.get(ProbeSidebarSeat);
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(sidebar.lastWidth).toBe(360);

    act(() => {
      app.get(LayoutClient).toggleSidebar();
    });
    // 收起后收到的是图标轨的宽（`SIDEBAR_COLLAPSED`），不是 0——与上游一致。
    expect(sidebar.lastWidth).toBe(56);
    expect(JSON.parse(localStorage.getItem("dsh.layout.widths") ?? "null")).toEqual({
      sidebar: 0,
      rightbar: 420,
    });
    view.unmount();
    localStorage.removeItem("dsh.layout.widths");
  });
});
