// 只读 composer（`conversation.composer`，chain 位置）：`one-shot` 与 `unknown` 两类子代理会话显示只读提示、
// 不让输入区接管；其余会话 `seatSelect()` 返回 `null`，交给别的 composer 条目（判据照上游 `ui-subagent`）。
//
// chain 位置由上游 `ui-conversation` 的行声明并渲染（`renderSlotChain`）；本座位不声明子位置、不调 `renderSlotChain`。
import type { ReactNode } from "react";
import { Injectable } from "@morlay/zephyr";
import { propertyOf } from "@morlay/zephyr-app/contract";
import { Seat, SlotSeat, type SlotComponent } from "@morlay/zephyr-ui/contract";
import { ConversationComposerSlot } from "../slots/dsh-client-ui-conversation.slots.ts";
import { SubagentDictionary, type SubagentKey } from "./subagent.locales.ts";

/** 只读提示拿到的平铺 props（`matched` 是 chain 选中时 `select` 的返回值）。 */
interface ReadOnlyNoticeProps {
  readonly matched: { readonly reason: string };
  readonly t: (key: SubagentKey) => string;
}

/**
 * 只读提示：说明这类子代理会话为什么不能输入。
 * @param props - 选中原因与文案函数。
 * @returns `role=status` 的只读提示。
 */
export function SubagentReadOnlyNotice(props: ReadOnlyNoticeProps): ReactNode {
  const oneShot = props.matched.reason === "one-shot";
  return (
    <div role="status" data-role="subagent-readonly">
      <strong>{props.t(oneShot ? "readonly.oneShot.title" : "readonly.title")}</strong>
      <span>{props.t(oneShot ? "readonly.oneShot.body" : "readonly.unknown.body")}</span>
    </div>
  );
}

/**
 * chain 位置的 owner currency 里的子代理模式（`owner.session?.subagent?.address.mode`）。
 * @param owner - chain 位置给的 owner。
 * @returns 模式字符串；不是子代理会话时 `undefined`。
 */
function subagentModeOf(owner: object): string | undefined {
  const session = propertyOf(owner, "session");
  const address = propertyOf(propertyOf(session, "subagent"), "address");
  const mode = propertyOf(address, "mode");
  return typeof mode === "string" ? mode : undefined;
}

/** `conversation.composer` 的只读座位：`one-shot` / `unknown` 两类子代理会话由它接管输入区。 */
@Injectable()
@Seat(ConversationComposerSlot, { priority: -10 })
export class SubagentReadOnlySeat extends SlotSeat<typeof ConversationComposerSlot> {
  /** @returns 字典类（组件 props 上物化 `t`）。 */
  protected override seatLocale(): typeof SubagentDictionary {
    return SubagentDictionary;
  }

  /**
   * 认领判据（照上游 `ui-subagent` 的 `selectReadOnlySubagent`）：
   * `unknown` → `{ reason: "unknown" }`、`one-shot` → `{ reason: "one-shot" }`，其余 `null`（让别的条目接管）。
   * @returns 认领函数。
   */
  protected override seatSelect(): (owner: object) => unknown {
    return (owner) => {
      const mode = subagentModeOf(owner);
      if (mode === "unknown") return { reason: "unknown" };
      if (mode === "one-shot") return { reason: "one-shot" };
      return null;
    };
  }

  /** @returns 只读提示组件。 */
  protected override seatComponent(): SlotComponent<never> {
    return SubagentReadOnlyNotice;
  }
}
