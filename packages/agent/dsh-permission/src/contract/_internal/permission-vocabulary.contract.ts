// 审批面的**上游词汇**：`ApprovalPolicy`（`UserApproval` 契约的取值域与实现方配置里都用它）。
//
// 集中在契约面：扩展层只许引能力层的出口（`packages/agent-ex/AGENTS.md` 判据②）。`export type` 擦除后不建绑定。
export type { ApprovalPolicy } from "@deepseek-ai/dsh-user-approval";
