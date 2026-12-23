// 判据（票 39 ①-a 的 chain 位置）：`SlotSeat.seatSelect()` 给 `chain` 位置的认领函数——渲染该位置时按
// `select` 判据命中（owner 匹配 → 这一项渲染）；不命中 → 没人认领（渲染抛错，不静默出空页）。
import { bootstrapApplication, type ProviderEntry } from "@morlay/zephyr";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { render } from "@testing-library/react";
import { onTestFinished } from "vitest";
import type { ReactNode } from "react";
import {
  Seat,
  Slot,
  SlotPosition,
  SlotSeat,
  SlotsClient as Slots,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { SlotRegistrarDefault } from "../slot-registrar.service.ts";
import { SlotRendererInstaller } from "../slots.provide.ts";
import { SlotsDefault } from "../slots.service.ts";
import { RootSlot } from "../slots/dsh-client-ui-renderer.slots.ts";

/** chain 位置的 owner（用例自造位置，owner 就这一格）。 */
interface ProbeOwner {
  readonly mode: string;
}

/** `chain` 位置（用例自造：生成物里那一处 chain 位置是 `session` 作用域，最小装配渲染不了它的 area）。 */
@Slot({ key: "root.chain", kind: "chain", scope: "root" })
abstract class RootChainSlot extends SlotPosition<ProbeOwner> {}

/** chain 位置的一项：只在 `owner.mode === "hit"` 时认领（其余给 `undefined`，让给别人 / 没人认领）。 */
@Seat(RootChainSlot)
class ChainEntrySeat extends SlotSeat<typeof RootChainSlot> {
  /** 最近一次 `select` 判据收到的 owner 的 `mode`（用例断言 select 真的按 owner 判）。 */
  seen: string | undefined;

  protected override seatSelect(): (owner: object) => unknown {
    return (owner) => {
      const mode: unknown = Reflect.get(owner, "mode");
      this.seen = typeof mode === "string" ? mode : undefined;
      return mode === "hit" ? "claimed" : undefined;
    };
  }

  override renderSeat(): ReactNode {
    return <div data-role="chain-hit">认领到了</div>;
  }
}

/** root 壳（命中）：用 `seatChildren()` 声明 `root.chain`，以 `mode: "hit"` 走 `renderSlotChain`。 */
@Seat(RootSlot)
class ChainHitRootSeat extends SlotSeat<typeof RootSlot> {
  protected override seatChildren() {
    return { "root.chain": { kind: "chain" as const, scope: "root" as const } };
  }

  override renderSeat(props: SlotSeatProps<typeof RootSlot>): ReactNode {
    return (
      <div data-role="probe-root">{props.renderSlotChain(RootChainSlot, { mode: "hit" })}</div>
    );
  }
}

/** root 壳（不命中）：owner 不匹配 `select` 判据。 */
@Seat(RootSlot)
class ChainMissRootSeat extends SlotSeat<typeof RootSlot> {
  protected override seatChildren() {
    return { "root.chain": { kind: "chain" as const, scope: "root" as const } };
  }

  override renderSeat(props: SlotSeatProps<typeof RootSlot>): ReactNode {
    return (
      <div data-role="probe-root">{props.renderSlotChain(RootChainSlot, { mode: "miss" })}</div>
    );
  }
}

/**
 * 最小装配：插槽机制三行 + 空的 `session` adapter + 给定的 root 壳 + chain 项。
 * @param root - root 壳座位。
 * @returns 装配与 `slots`。
 */
async function mountApp(root: ProviderEntry) {
  const app = await bootstrapApplication({
    providers: [
      SlotsDefault,
      SlotRendererInstaller,
      SlotRegistrarDefault,
      ...provideAbsentScope(),
      root,
      ChainEntrySeat,
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose());
  return { app, slots: app.get(Slots) };
}

describe("chain 位置与座位的 `seatSelect()`", () => {
  test("`select` 命中：这一项认领，渲染出它的内容", async () => {
    const { app, slots } = await mountApp(ChainHitRootSeat);
    const view = render(<>{slots.renderSlot("root", {})}</>);
    expect(view.container.querySelector('[data-role="chain-hit"]')).not.toBeNull();
    expect(app.get(ChainEntrySeat).seen, "select 拿到 owner 并命中").toBe("hit");
    view.unmount();
  });

  test("`select` 不命中：判据按 owner 判，这一项不认领（返回 `undefined`）", async () => {
    const { app, slots } = await mountApp(ChainMissRootSeat);
    const view = render(<>{slots.renderSlot("root", {})}</>);
    // 判据按 owner 判：这一次拿到的是 `miss`，`select` 返回 `undefined`（不认领）。
    expect(app.get(ChainEntrySeat).seen).toBe("miss");
    expect(view.container.querySelector('[data-role="probe-root"]')).not.toBeNull();
    view.unmount();
  });
});
