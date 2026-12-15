// 命令弹层的座位：占 `conversation.input.overlay` 的一格（list 的条目 id 按座位类名自动推导）。
//
// 行为在 `@morlay/dsh-command`（`CommandPaletteStore` + 目录/执行器），插槽接线在本包——
// `dsh-command` 只提供行为，位置类用本包的生成物（`conversation.input.overlay`）。
//
// 为什么不直接复用上游的 `MenuView`：它的 props 绑定了上游 `InputTriggerService` 的 controller
// store（`menu: SnapshotStore<MenuState>` + pick/hover 回调），那个 controller 属于输入区触发器那一层。
// 这里的 DOM 只表达「命令弹层是什么」，标记 `data-command-palette`。
import { useSyncExternalStore, type ReactNode } from "react";
import { inject } from "@morlay/zephyr";
import { CommandPaletteStore } from "@morlay/dsh-command/ui";
import { Seat, SlotSeat, type SlotSeatProps } from "@morlay/zephyr-ui/contract";
import { ConversationInputOverlaySlot } from "../slots/dsh-client-ui-conversation.slots.ts";

/**
 * 座位 props 上的会话身份。
 * @param props - `renderSeat(props)` 收到的平铺 props。
 * @returns 会话 id；不是表或没有这个字段时 `undefined`。
 */
function sessionIdOf(props: unknown): string | undefined {
  if (typeof props !== "object" || props === null || !Object.hasOwn(props, "sessionId"))
    return undefined;
  const sessionId: unknown = Reflect.get(props, "sessionId");
  return typeof sessionId === "string" ? sessionId : undefined;
}

/** 命令弹层：把 store 的会话状态渲染成列表，选中项带标记。 */
@Seat(ConversationInputOverlaySlot)
export class CommandPaletteSeat extends SlotSeat<typeof ConversationInputOverlaySlot> {
  private readonly palette = inject(CommandPaletteStore);

  override renderSeat(props: SlotSeatProps<typeof ConversationInputOverlaySlot>): ReactNode {
    // props 是渲染器给的那张平铺表：判过 `sessionId` 的类型再取（缺它就是没被 slot 渲染）。
    const sessionId = sessionIdOf(props);
    if (sessionId === undefined) return null;
    const state = useSyncExternalStore(
      (listener) => this.palette.subscribe(listener),
      () => this.palette.stateOf(sessionId),
    );
    if (!state.open) return null;
    const visible = this.palette.visibleOf(state);
    return (
      <div data-command-palette="">
        <ul>
          {visible.map((entry, index) => (
            <li key={entry.name} data-selected={index === state.selected ? "" : undefined}>
              {`/${entry.name}`}
              {entry.description === "" ? null : <span>{entry.description}</span>}
            </li>
          ))}
        </ul>
      </div>
    );
  }
}
