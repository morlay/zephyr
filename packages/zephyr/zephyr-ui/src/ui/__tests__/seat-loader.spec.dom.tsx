// 判据（票 06）：座位用 `seatLoader()` 时装配期照旧同步注册一个加载壳，**首次渲染**才拉组件；
// 加载中渲染骨架、reject 渲染错误态与重试、成功后渲染真实组件；同一座位二次渲染不重复请求；
// 缓存随装配的生命周期（卸载后重新装配会重新请求）。`seatComponent()` 与 `seatLoader()` 二选一，
// 都给在装配期抛并点名座位类名。
import { bootstrapApplication, type ProviderEntry } from "@morlay/zephyr";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  Seat,
  SlotSeat,
  SlotsClient as Slots,
  type SeatLoaderModule,
  type SlotComponent,
  type SlotSeatProps,
  messageOf,
} from "@morlay/zephyr-ui/contract";
import type { SlotsClient } from "@morlay/zephyr-ui/contract";
import { SlotRegistrarDefault } from "../slot-registrar.service.ts";
import { SlotRendererInstaller } from "../slots.provide.ts";
import { SlotsDefault } from "../slots.service.ts";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { RootSlot } from "../slots/dsh-client-ui-renderer.slots.ts";

/** loader 解析出来的真实组件。 */
function LazyPageComponent(): ReactNode {
  return <div data-role="page">迟到的那一格</div>;
}

/** 一次待决的 loader：用例自己决定它成功、失败还是重试。 */
interface PendingLoad {
  readonly resolve: () => void;
  readonly reject: (reason: unknown) => void;
}

/** 这一轮里 loader 被调了几次（断言「装配期不请求」「二次渲染不重复请求」）。 */
let loadCount = 0;

/** 还没被结算的 loader。 */
let pendingLoads: PendingLoad[] = [];

/**
 * 用例脚本化的 loader：调一次记一笔，返回一个等用例结算的 Promise。
 * @returns 那个 Promise。
 */
function scriptedLoad(): Promise<SeatLoaderModule> {
  loadCount += 1;
  return new Promise<SeatLoaderModule>((resolve, reject) => {
    pendingLoads.push({ resolve: () => resolve({ default: LazyPageComponent }), reject });
  });
}

/** 让最早那次待决的 loader 成功。 */
async function resolveOldest(): Promise<void> {
  const oldest = pendingLoads.shift();
  if (oldest === undefined) throw new Error("没有待决的 loader");
  oldest.resolve();
  await act(async () => {
    await Promise.resolve();
  });
}

/** 让最早那次待决的 loader 失败。 */
async function rejectOldest(reason: unknown): Promise<void> {
  const oldest = pendingLoads.shift();
  if (oldest === undefined) throw new Error("没有待决的 loader");
  oldest.reject(reason);
  await act(async () => {
    await Promise.resolve();
  });
}

/** 按需加载的一格：组件要到首次渲染才拉。 */
@Seat(MainSlot, { entry: { entry: "lazy" } })
class LazyPageSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }

  protected override seatLoader(): Promise<SeatLoaderModule> {
    return scriptedLoad();
  }
}

/** root 壳：只渲染 `main` 的 `lazy` 那一格（加载壳就在这一格里）。 */
@Seat(RootSlot)
class ProbeRootSeat extends SlotSeat<typeof RootSlot> {
  override renderSeat(props: SlotSeatProps<typeof RootSlot>): ReactNode {
    return <div data-role="probe-root">{props.renderSlot(MainSlot, {}, { entryKey: "lazy" })}</div>;
  }
}

/** 同时给 `seatComponent()` 与 `seatLoader()` 的座位：装配期必须抛。 */
@Seat(MainSlot, { entry: { entry: "conflict" } })
class ConflictSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return null;
  }

  protected override seatComponent(): SlotComponent<never> {
    return LazyPageComponent;
  }

  protected override seatLoader(): Promise<SeatLoaderModule> {
    return Promise.resolve({ default: LazyPageComponent });
  }
}

/**
 * 装配一套最小 UI 链（布局行剔掉，root 由用例的壳占）。
 * @param extra - 额外要装的座位行。
 * @returns 装配与 `slots`。
 */
async function mountApp(extra: readonly ProviderEntry[] = []): Promise<Mounted> {
  const app = await bootstrapApplication({
    providers: [
      // 最小装配：只装插槽机制的三行（根壳由用例的座位占，`main` 的 children 才由它声明）。
      SlotsDefault,
      SlotRendererInstaller,
      SlotRegistrarDefault,
      ...provideAbsentScope(),
      ProbeRootSeat,
      ...extra,
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose());
  return { app, slots: app.get(Slots) };
}

/** 一次装配的结果。 */
interface Mounted {
  /** 装配本身（卸载要它）。 */
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  /** `slots` 契约面（`renderSlot` 从这里取）。 */
  readonly slots: SlotsClient;
}

describe("按需加载的加载壳", () => {
  test("装配期不请求；首次渲染出骨架，成功后渲染真实组件", async () => {
    loadCount = 0;
    pendingLoads = [];
    const { slots } = await mountApp([LazyPageSeat]);
    expect(loadCount, "装配期不该发起请求").toBe(0);

    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(loadCount, "首次渲染触发 loader").toBe(1);
    expect(view.container.querySelector('[data-role="seat-skeleton"]')).not.toBeNull();

    await resolveOldest();
    await waitFor(() => {
      expect(view.container.querySelector('[data-role="page"]')).not.toBeNull();
    });
    expect(view.container.textContent).toContain("迟到的那一格");
    view.unmount();
  });

  test("reject 渲染错误态与重试按钮；点重试再触发 loader，成功后渲染组件", async () => {
    loadCount = 0;
    pendingLoads = [];
    const { slots } = await mountApp([LazyPageSeat]);
    const view = render(<>{slots.renderSlot("root", {})}</>);

    await rejectOldest(new Error("chunk 拉不下来"));
    await waitFor(() => {
      expect(view.container.querySelector('[data-role="seat-load-error"]')).not.toBeNull();
    });
    expect(view.container.textContent).toContain("chunk 拉不下来");

    const retry = view.container.querySelector('[data-role="button"]');
    expect(retry, "错误态要有重试按钮").not.toBeNull();
    if (retry !== null) fireEvent.click(retry);
    expect(loadCount, "重试再触发一次 loader").toBe(2);
    expect(view.container.querySelector('[data-role="seat-skeleton"]')).not.toBeNull();

    await resolveOldest();
    await waitFor(() => {
      expect(view.container.querySelector('[data-role="page"]')).not.toBeNull();
    });
    expect(view.container.querySelector('[data-role="seat-load-error"]')).toBeNull();
    view.unmount();
  });

  test("同一座位的多次渲染不重复触发 loader", async () => {
    loadCount = 0;
    pendingLoads = [];
    const { slots } = await mountApp([LazyPageSeat]);
    const view = render(<>{slots.renderSlot("root", {})}</>);
    await resolveOldest();
    await waitFor(() => {
      expect(view.container.querySelector('[data-role="page"]')).not.toBeNull();
    });

    view.rerender(<>{slots.renderSlot("root", {})}</>);
    expect(loadCount).toBe(1);
    expect(view.container.querySelector('[data-role="page"]')).not.toBeNull();
    view.unmount();
  });

  test("缓存随装配的生命周期：卸载后重新装配会重新请求", async () => {
    loadCount = 0;
    pendingLoads = [];
    const first = await mountApp([LazyPageSeat]);
    const view = render(<>{first.slots.renderSlot("root", {})}</>);
    await resolveOldest();
    await waitFor(() => {
      expect(view.container.querySelector('[data-role="page"]')).not.toBeNull();
    });
    expect(loadCount).toBe(1);
    view.unmount();
    await first.app.dispose();

    const second = await mountApp([LazyPageSeat]);
    const view2 = render(<>{second.slots.renderSlot("root", {})}</>);
    expect(loadCount, "新装配应重新请求（缓存不是模块级的）").toBe(2);
    await resolveOldest();
    await waitFor(() => {
      expect(view2.container.querySelector('[data-role="page"]')).not.toBeNull();
    });
    view2.unmount();
  });

  test("`seatComponent()` 与 `seatLoader()` 二选一：都给在装配期抛，点名座位类名", async () => {
    let failure: unknown;
    try {
      await mountApp([ConflictSeat]);
    } catch (error) {
      failure = error;
    }
    expect(messageOf(failure), "装配应因座位冲突起不来").toContain("ConflictSeat");
  });
});
