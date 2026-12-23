// 会话的两页座位（`main` 的 `conversation` 键与 `conversation-view` 键的影子覆盖）：
// - `ConversationPageSeat`：`/conversations/{id}`（`{id}` 投射到 `session` 作用域）；
// - `ConversationViewPageSeat`：`/conversations/{id}/{view}`（`view` 走严格校验：必须是 `conversation.view` 已登记条目的身份）。
//
// 两页共用同一会话壳（`ConversationPanelSeat`）：桥组件只把 `main.conversation` 那一格渲出来——页面内容仍是上游
// 那一链（`ConversationRoot` → `ConversationMainPanel` → `conversation.header` + `conversation.content` 工厂），
// 本座位只为挂 `@PageRoute` 与 `scope`，两页的渲染与 `seatChildren()` 不重复写。
//
// 为什么用 `seatComponent()` 而不是 `renderSeat`：`SlotSeatProps.renderSlot` 收的是**位置类**，而 `main.conversation`
// 在生成物里没有位置类（`layout.slots.ts` 的 children 跳过 `main → main.conversation`）；`seatComponent()` 走渲染器
// 的原版 props（`renderSlot(key, owner, opts)`），渲染它的授权来自 `seatChildren()` 声明的那一格。
import type { ReactNode } from "react";
import {
  PageRoute,
  SESSION_SCOPE_NAME,
  Seat,
  SlotSeat,
  type SlotComponent,
  type SlotSpec,
} from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/ui";
import { ConversationViewSlot } from "../slots/dsh-client-ui-conversation.slots.ts";

/** 桥组件收到的 props：渲染器给的原版 `renderSlot`（`main.conversation` 的 owner 是空对象）。 */
interface PanelBridgeProps {
  readonly renderSlot: (key: string, owner: object) => ReactNode;
}

/**
 * 把 `main.conversation` 这一格渲出来（上游 `ConversationPanel` 做的就是这一件事）。
 * @param props - 渲染器给的平铺 props。
 * @returns 会话主面板。
 */
function PanelBridge({ renderSlot }: PanelBridgeProps): ReactNode {
  return renderSlot("main.conversation", {});
}

/**
 * 会话两页共用的座位基类：同一桥渲染 `main.conversation`、同一份 `seatChildren()` 声明它；
 * 子类各自只挂 `@Seat`（`main` 的条目键）与 `@PageRoute`。
 */
export abstract class ConversationPanelSeat extends SlotSeat<typeof MainSlot> {
  /**
   * 声明 `main.conversation` 子位置（上游那一格的注册选项带的是同一份；`seatChildren()` 与位置类元数据合并，
   * 已声明过时跳过，不触 `already declared`）——桥组件渲染它靠这条授权。
   * @returns children 声明表。
   */
  protected override seatChildren(): Readonly<Record<string, SlotSpec>> {
    return { "main.conversation": { kind: "single", scope: "session-maybe" } };
  }

  /** @returns 桥组件（`renderSlot` 的收键形态只在 `seatComponent` 这一支拿得到）。 */
  protected override seatComponent(): SlotComponent<never> {
    return PanelBridge;
  }
}

/**
 * 会话页的座位：影子 `main` 的 `conversation` 键（上游 `ui-conversation` 的 `ConversationPanel` 那一格，缺省 0）。
 */
@Seat(MainSlot, { entry: { entry: "conversation" }, priority: -1 })
// `activePanel: "none"`：会话页等于「没有全局面板」（`selectPanel(null)`）——`main` 回到 `conversation` 键，
// 右栏的「当前面板是不是全局面板」判据（`activePanelId === null`）因此成立（否则右栏被判为被全局面板挡着、不可见）。
@PageRoute("/conversations/{id}", { scope: SESSION_SCOPE_NAME, activePanel: "none" })
export class ConversationPageSeat extends ConversationPanelSeat {}

/**
 * 会话子视图页的座位：`conversation-view` 键（`/conversations/{id}/{view}`），与 `ConversationPageSeat` 同一会话壳。
 * `view` 段走严格校验（`strict`）：不是 `conversation.view` 已登记条目的身份时当未匹配（地址被规范化回去）。
 */
@Seat(MainSlot, { entry: { entry: "conversation-view" }, priority: -1 })
@PageRoute("/conversations/{id}/{view}", {
  slots: [{ position: ConversationViewSlot, param: "view" }],
  strict: true,
  scope: SESSION_SCOPE_NAME,
  // 同 `ConversationPageSeat`：会话的子视图页也不是全局面板（右栏照常可见）。
  activePanel: "none",
})
export class ConversationViewPageSeat extends ConversationPanelSeat {}
