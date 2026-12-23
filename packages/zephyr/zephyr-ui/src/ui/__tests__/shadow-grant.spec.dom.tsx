// 判据：**真渲染器**（`UiRendererClient.mount`）下，影子覆盖的注册项也拿到 `entry.children` 授权——
// 两个座位**共用同一个桥组件**（真装配里 `ConversationPageSeat` / `ConversationViewPageSeat` 同基类共享
// 一个 `PanelBridge`）：机制不能用「按组件找 entry」定位刚注册的那条，要用注册前后的差集。
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, provideAbsentScope, test } from "@morlay/zephyr-ui/testing";
import { vi } from "vitest";
import type { ReactNode } from "react";
import {
  Seat,
  Slot,
  SlotPosition,
  SlotSeat,
  UiRendererClient,
  type SlotComponent,
} from "@morlay/zephyr-ui/contract";
import { provideUi } from "../provide.ts";
import { RootStandardFallback } from "../root-standard-fallback.ts";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { ConfigFormsStub, RemoteStub } from "./support/stubs.ts";

/** `main.conversation` 位置（用例自造，`root` 作用域）。 */
@Slot({ key: "main.conversation", kind: "single", scope: "root" })
abstract class MainConversationSlot extends SlotPosition {}

/** 子位置内容。 */
@Seat(MainConversationSlot)
class ConversationContentSeat extends SlotSeat<typeof MainConversationSlot> {
  override renderSeat(): ReactNode {
    return <div data-role="conversation-content">对话</div>;
  }
}

/** 两个座位共用的桥组件（上游形态：收键形态的 `renderSlot`）。 */
function PanelBridge(props: { renderSlot: (key: string, owner: object) => ReactNode }): ReactNode {
  return <div data-role="bridge">{props.renderSlot("main.conversation", {})}</div>;
}

/** 上游那一项（priority 0）。 */
@Seat(MainSlot, { entry: { entry: "conversation" } })
class UpstreamShellSeat extends SlotSeat<typeof MainSlot> {
  protected override seatChildren() {
    return { "main.conversation": { kind: "single" as const, scope: "root" as const } };
  }

  protected override seatComponent(): SlotComponent<never> {
    return PanelBridge as SlotComponent<never>;
  }
}

/** 影子项（priority -1）：同一格、同一份 `seatChildren()`、同一个桥组件。 */
@Seat(MainSlot, { entry: { entry: "conversation" }, priority: -1 })
class ShadowShellSeat extends SlotSeat<typeof MainSlot> {
  protected override seatChildren() {
    return { "main.conversation": { kind: "single" as const, scope: "root" as const } };
  }

  protected override seatComponent(): SlotComponent<never> {
    return PanelBridge as SlotComponent<never>;
  }
}

describe("真渲染器下的影子 children 授权", () => {
  test("上游先注册、影子后注册（共用桥组件）：不抛、影子拿得到 `renderSlot` 并渲染出子位置内容", async () => {
    const app = await bootstrapApplication({
      providers: [
        ConfigFormsStub,
        RemoteStub,
        ...provideUi(),
        RootStandardFallback,
        ...provideAbsentScope(),
        ConversationContentSeat,
        UpstreamShellSeat,
        ShadowShellSeat,
      ],
      timeoutMs: 20_000,
    });
    try {
      const container = document.createElement("div");
      document.body.append(container);
      const unmount = app.get(UiRendererClient).mount(container);
      await vi.waitFor(
        () => {
          expect(container.innerHTML).toContain('data-role="conversation-content"');
        },
        { timeout: 15_000, interval: 25 },
      );
      expect(container.innerHTML).toContain('data-role="bridge"');
      unmount();
      container.remove();
    } finally {
      await app.dispose();
    }
  });
});
