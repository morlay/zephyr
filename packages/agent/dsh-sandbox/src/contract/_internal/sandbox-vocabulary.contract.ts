// 沙箱面的**上游词汇**：策略、执行模式与受限 argv（契约签名与实现方签名里出现的纯类型）。
//
// 集中在契约面：扩展层只许引能力层的出口（`packages/agent-ex/AGENTS.md` 判据②）。`export type` 擦除后不建绑定。
export type { ConfinedArgv, SandboxExecutionPolicy, SandboxMode } from "@deepseek-ai/dsh-sandbox";
