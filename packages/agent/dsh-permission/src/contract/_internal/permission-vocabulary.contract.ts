// 审批面的**上游词汇**：`ApprovalPolicy`（`UserApproval` 契约的取值域与实现方配置里都用它）。
//
// 集中在契约面：扩展层只许引能力层的出口（`packages/agent-ex/AGENTS.md` 判据②）。`export type` 擦除后不建绑定。
export type { ApprovalPolicy } from "@deepseek-ai/dsh-user-approval";

// 审批与提问的**答复词与配对标识**（契约的取值域）：扩展层实现 `Approval` / `UserQuestions` 的第二实现时
// 用它们标类型（`ApprovalOutcome` 与 `ApprovalRequestId` 在 `user-approval`，`AskUserQuestionAnswer` 在
// `user-questions`；都是纯类型面，擦除后不建绑定）。
export type { ApprovalOutcome, ApprovalRequestId } from "@deepseek-ai/dsh-user-approval/types";
export type { AskUserQuestionAnswer } from "@deepseek-ai/dsh-user-questions/types";
