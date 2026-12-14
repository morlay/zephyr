// 权限档位表：一个档位同时写沙箱模式与批准策略两个开关。
//
// **没有自己的档位类型**：键就是沙箱模式（`PresetSpec["sandbox"]`，上游 `SandboxMode` 那三档）。
// 曾经在这里立过 `PermissionMode` 别名，那是把沙箱的概念在权限域又抄了一份——删掉它，
// 消费方要类型就取沙箱的（`@morlay/dsh-sandbox/contract` 的 `SandboxPolicy.defaultMode`）。
import type { PresetSpec } from "@deepseek-ai/dsh-permission-presets";

// 三个档位与它们的开关组合：**一份表**同时供「预设表」与「批准默认策略」用，
// 免得两处各写一遍 `danger-full-access ⇒ never`。
export const PERMISSION_PRESETS: Record<PresetSpec["sandbox"], PresetSpec> = {
  "read-only": { sandbox: "read-only", approval: "ask" },
  "workspace-write": { sandbox: "workspace-write", approval: "ask" },
  "danger-full-access": { sandbox: "danger-full-access", approval: "never" },
};
