// 存储面的**上游词汇**：`Storage` 契约的 backend 形状与 KV 单元（不是 Context 服务，生成器产不出）。
//
// 集中在契约面：扩展层只许引能力层的出口（`packages/agent-ex/AGENTS.md` 判据②）。`export type` 擦除后不建绑定。
export type { KvFacet, KvUnit, KvUnitDescriptor, StorageBackend } from "@deepseek-ai/dsh-storage";
