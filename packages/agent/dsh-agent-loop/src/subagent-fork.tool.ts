// 子代理 `fork` 工具行：与 `subagent.tool.ts` 同一个上游插件、同一组注入。
//
// **不共用基类**：装配合并按 `providerBase` 去重（`fromCordis` 的子类指回被配置的类），
// 共用基类会让两条行活下只剩一条。两条行各自是一个 `@Injectable()` 类，判别靠类身份。
import * as ToolSubagentPlugin from "@deepseek-ai/dsh-tool-subagent";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SystemPrompt } from "@morlay/dsh-agent/contract";
import { Tools } from "@morlay/dsh-agent/contract";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { Subagents } from "@morlay/dsh-agent/contract";

@Injectable()
export class ToolSubagentFork extends fromCordis(ToolSubagentPlugin, {
  deps: {
    tools: Tools,
    subagents: Subagents,
    systemPrompt: SystemPrompt,
    sessionProjections: SessionProjections,
  },
}) {}
