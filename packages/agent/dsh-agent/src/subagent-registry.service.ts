// subagent 运行时：上游 `SubagentRuntime` 经 `fromCordis` 接管。
//
// `subagent` 命名空间（设置页「子智能体」卡片：`maxDepth` / `maxActiveSubagents`）由 `@Setting` 声明：
// schema 就是上游 `SubagentRuntime.Config`。
import { SubagentRuntime } from "@deepseek-ai/dsh-subagent";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SettingDeclaration as Setting, settingRow } from "@morlay/dsh-setting";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { WorkingDirectory } from "@morlay/dsh-agent/contract";
import { Subagents } from "@morlay/dsh-agent/contract";

@Injectable()
@Setting({ ns: "subagent", config: SubagentRuntime.Config })
export class SubagentRegistryDefault extends settingRow(
  fromCordis(Subagents, SubagentRuntime, {
    deps: { workingDirectory: WorkingDirectory, sessionProjections: SessionProjections },
  }),
) {}
