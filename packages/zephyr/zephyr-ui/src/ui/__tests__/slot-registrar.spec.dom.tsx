// 新插槽机制的运行期判据：生成的位置类 + `@Seat` 座位 + 代理注册（位置类翻成上游 `SlotMap` 键）。
//
// 位置类用生成物（`RootSlot` → `ShellOverlaySlot` → `ContextMenuContentSlot`）；上游 `Slots` 仍是运行期宿主。
import { bootstrapApplication, without } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { onTestFinished } from "vitest";
import { Seat, SlotRegistrar, SlotSeat, type SlotSeatProps } from "@morlay/zephyr-ui/contract";
import { LayoutDefault, provideUi } from "../index.ts";
import { ContextMenuContentSlot } from "../slots/dsh-client-ui-context-menu.slots.ts";
import { ShellOverlayEntries, ShellOverlaySlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { RootSlot } from "../slots/dsh-client-ui-renderer.slots.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** 框架座位：占 `root`（children 声明出 `shell.overlay` 等）。 */
@Seat(RootSlot)
class RootSeat extends SlotSeat<typeof RootSlot> {
  override renderSeat(props: SlotSeatProps<typeof RootSlot>) {
    // 类型层：座位里渲染子位置收位置类（不是字符串键）。
    void props.renderSlot;
    return null;
  }
}

/** 浮层座位：`shell.overlay`（list）的一格（条目身份取生成物的常量表）。 */
@Seat(ShellOverlaySlot, { entry: { id: ShellOverlayEntries.workspaceRowToast } })
class OverlaySeat extends SlotSeat<typeof ShellOverlaySlot> {
  override renderSeat(props: SlotSeatProps<typeof ShellOverlaySlot>) {
    void props.renderSlot;
    return null;
  }
}

/** 缺省条目身份的座位：`list` 位置不写 entry，id 按座位类名推导。 */
@Seat(ShellOverlaySlot)
class AutoIdSeat extends SlotSeat<typeof ShellOverlaySlot> {
  override renderSeat(): null {
    return null;
  }
}

/** 菜单内容座位：`contextMenu.content`（keyed）的 `tab` 格。 */
@Seat(ContextMenuContentSlot, { entry: { entry: "tab" } })
class ContentSeat extends SlotSeat<typeof ContextMenuContentSlot> {
  override renderSeat(): null {
    return null;
  }
}

describe("插槽代理注册与座位", () => {
  test("座位按位置类注册进上游 SlotRegistry：条目落在位置类上，children 由元数据声明", async () => {
    const app = await bootstrapApplication({
      providers: [
        ...provideUi(without(LayoutDefault)),
        ConfigFormsStub,
        RemoteStub,
        RootSeat,
        OverlaySeat,
        AutoIdSeat,
        ContentSeat,
      ],
      timeoutMs: 10_000,
    });
    onTestFinished(() => app.dispose());
    const registrar = app.get(SlotRegistrar);
    expect(registrar.positionOf(RootSlot).entries()).toHaveLength(1);
    expect(registrar.positionOf(RootSlot).declared()?.children).toContain("shell.overlay");
    // `shell.overlay` 上还有机制行自己的条目（右键菜单 / 拖拽提示）：我们的座位按 id 认得出。
    expect(
      registrar
        .positionOf(ShellOverlaySlot)
        .entries()
        .some((entry) => entry.entry === ShellOverlayEntries.workspaceRowToast),
    ).toBe(true);
    expect(
      registrar
        .positionOf(ContextMenuContentSlot)
        .entries()
        .some((entry) => entry.entry === "tab"),
    ).toBe(true);
  });
  test("list 位置的条目 id 按座位类名自动推导（不手写 entry）", async () => {
    const app = await bootstrapApplication({
      providers: [
        ...provideUi(without(LayoutDefault)),
        ConfigFormsStub,
        RemoteStub,
        RootSeat,
        AutoIdSeat,
      ],
      timeoutMs: 10_000,
    });
    onTestFinished(() => app.dispose());
    const entries = app.get(SlotRegistrar).positionOf(ShellOverlaySlot).entries();
    expect(entries.some((entry) => entry.entry === "AutoIdSeat")).toBe(true);
  });

  test("条目身份用生成物的常量表（不写裸 id）", () => {
    expect(ShellOverlayEntries.workspaceRowToast).toBe("workspace.row-toast");
  });
});
