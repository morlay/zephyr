import { provide } from "@morlay/zephyr";
import { ApprovalSlot } from "./approval-slot.ts";
import { UserQuestionsSlots } from "./user-questions-slots.ts";

/**
 * permission 的两个**位置**：批准弹层（`approval`）与用户提问（`userQuestions`）。
 *
 * 与 `provideApproval()` / `providePermissionUi()` 是两段（面 / 位置），都由 `provideConversationUi()`
 * 组合并按依赖顺序排好：位置贡献要求会话界面已就位，那条先后在入口内部，装配面看不到。
 */
export const provideUserQuestionsSlots = provide([ApprovalSlot, UserQuestionsSlots]);
