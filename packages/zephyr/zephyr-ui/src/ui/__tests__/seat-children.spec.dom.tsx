// 判据（票 39 ①-a 阻塞的机制支持）：`SlotSeat.seatChildren()` 给条目声明子位置——影子座位盖住 `main` 的
// `conversation` 格时把 `main.conversation` 子位置补上（上游那份注册项带 children，我们的座位不带就丢）。
// 带上：子位置被声明、渲染得出来；不带：子位置没人声明、渲染抛错（不静默出空页）。
import { bootstrapApplication, type ProviderEntry } from "@morlay/zephyr";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { render } from "@testing-library/react";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  Seat,
  Slot,
  SlotPosition,
  SlotRegistrar,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { SlotRegistrarDefault } from "../slot-registrar.service.ts";
import { SlotRendererInstaller } from "../slots.provide.ts";
import { SlotsDefault } from "../slots.service.ts";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { RootSlot } from "../slots/dsh-client-ui-renderer.slots.ts";

/** `main.conversation` 位置（用例自造：上游那个位置本批生成物里没有位置类）。 */
// 上游那个位置的 scope 是 `session-maybe`；用例用 `root`（最小装配没有 `session` 的 area renderer），
// 测的是 children 声明与渲染这条机制，与 scope 无关。
@Slot({ key: "main.conversation", kind: "single", scope: "root" })
abstract class MainConversationSlot extends SlotPosition {}

/** 对话正文：`main.conversation` 的单格内容。 */
@Seat(MainConversationSlot)
class ConversationContentSeat extends SlotSeat<typeof MainConversationSlot> {
  override renderSeat(): ReactNode {
    return <div data-role="conversation-content">对话</div>;
  }
}

/** 影子座位：盖住 `main` 的 `conversation` 格，并用 `seatChildren()` 补上 `main.conversation` 子位置。 */
@Seat(MainSlot, { entry: { entry: "conversation" }, priority: -1 })
class ConversationShellSeat extends SlotSeat<typeof MainSlot> {
  protected override seatChildren() {
    return { "main.conversation": { kind: "single" as const, scope: "root" as const } };
  }

  override renderSeat(props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return <div data-role="conversation-shell">{props.renderSlot(MainConversationSlot, {})}</div>;
  }
}

/** 上游那一项（priority 0）：先声明 `main.conversation`（影子覆盖它的那一格）。 */
@Seat(MainSlot, { entry: { entry: "conversation" } })
class UpstreamShellSeat extends SlotSeat<typeof MainSlot> {
  protected override seatChildren() {
    return { "main.conversation": { kind: "single" as const, scope: "root" as const } };
  }

  override renderSeat(): ReactNode {
    return <div data-role="upstream-shell" />;
  }
}

/** 不带 `seatChildren()` 的影子座位：子位置没人声明。 */
@Seat(MainSlot, { entry: { entry: "conversation-plain" }, priority: -1 })
class PlainShellSeat extends SlotSeat<typeof MainSlot> {
  override renderSeat(): ReactNode {
    return <div data-role="plain-shell" />;
  }
}

/** root 壳：渲染 `main` 的 `conversation` 那一格（影子座位在那里）。 */
@Seat(RootSlot)
class ProbeRootSeat extends SlotSeat<typeof RootSlot> {
  override renderSeat(props: SlotSeatProps<typeof RootSlot>): ReactNode {
    return (
      <div data-role="probe-root">
        {props.renderSlot(MainSlot, {}, { entryKey: "conversation" })}
      </div>
    );
  }
}

/**
 * 最小装配：插槽机制三行 + 空的 `session` adapter + root 壳（`main` 的 children 由它声明）+ 给定的壳座位。
 * @param shells - 影子座位行。
 * @returns 装配、`slots` 与 `SlotRegistrar`。
 */
async function mountApp(shells: readonly ProviderEntry[]) {
  const app = await bootstrapApplication({
    providers: [
      SlotsDefault,
      SlotRendererInstaller,
      SlotRegistrarDefault,
      ...provideAbsentScope(),
      ProbeRootSeat,
      ConversationContentSeat,
      ...shells,
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose());
  return { app, slots: app.get(Slots), registrar: app.get(SlotRegistrar) };
}

describe("座位的 `seatChildren()`：影子覆盖同格时补子位置声明", () => {
  test("带上 `seatChildren()`：`main.conversation` 被声明，子位置渲染得出来", async () => {
    const { slots, registrar } = await mountApp([ConversationShellSeat]);
    expect(
      registrar.positionOf(MainConversationSlot).declared(),
      "影子座位把 `main.conversation` 子位置声明补上了",
    ).toBeDefined();
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(view.container.querySelector('[data-role="conversation-shell"]')).not.toBeNull();
    expect(view.container.querySelector('[data-role="conversation-content"]')).not.toBeNull();
    view.unmount();
  });

  test("不带 `seatChildren()`：子位置没人声明，渲染抛错（不静默出空页）", async () => {
    const { slots, registrar } = await mountApp([PlainShellSeat]);
    expect(
      registrar.positionOf(MainConversationSlot).declared(),
      "没人声明 `main.conversation`",
    ).toBeUndefined();
    expect(() => slots.renderSlot("main.conversation", {})).toThrow();
  });

  test("影子覆盖上游项（子位置已由上游声明）：不抛、影子拿得到 `renderSlot` 并渲染出内容", async () => {
    // 上游先注册、影子后注册。
    const first = await mountApp([UpstreamShellSeat, ConversationShellSeat]);
    const view = render(<>{first.slots.renderSlot("root", {})}</>);
    expect(view.container.querySelector('[data-role="upstream-shell"]'), "影子胜出").toBeNull();
    expect(view.container.querySelector('[data-role="conversation-content"]')).not.toBeNull();
    view.unmount();
    await first.app.dispose();

    // 影子先注册、上游后注册。
    const second = await mountApp([ConversationShellSeat, UpstreamShellSeat]);
    const view2 = render(<>{second.slots.renderSlot("root", {})}</>);
    expect(view2.container.querySelector('[data-role="conversation-content"]')).not.toBeNull();
    view2.unmount();
  });
});
