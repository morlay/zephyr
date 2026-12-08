// 工作区面的**上游词汇**：`WorkspaceDomainState`（存储域状态，`WorkspaceRegistry` 的落库形状）。
//
// 集中在契约面：扩展层只许引能力层的出口（`packages/agent-ex/AGENTS.md` 判据②）。`export type` 擦除后不建绑定。
export type { WorkspaceDomainState } from "@deepseek-ai/dsh-workspace";
export type { Workspace } from "@deepseek-ai/dsh-workspace/types";
