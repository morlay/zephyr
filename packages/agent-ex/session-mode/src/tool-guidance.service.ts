// 工具说明的送达面：**一条幂等的常驻签名块**（按步 user 消息，幂等键 `tool-signatures`）。
//
// 上游 `description` / `guidance.text` 原样送达（不汉化、不改写定义对象、不剥参数 schema）。
// 组由 `guidance.section` 推导（`./guidance/tool-groups.ts`）：
// - **常驻组**当前可见的工具 → TS 签名（`interface ToolsSdk` 成员，doc 用上游 description 首行）；
// - **按需组**（全量注册项）→ 一行一组清单，签名由 `describe_tool({ group })` 现取并放行。
// 文本不变就不重发（比 `latestReminderText`），改的是 user 消息而不是 system 前缀。
import type { Agent } from "@morlay/dsh-agent/contract";
import { ToolRegistrations } from "@morlay/dsh-agent/contract";
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { SessionScope } from "@morlay/session-mode/contract";
import { groupLookupOf, isProtectedTool } from "./guidance/tool-groups.ts";
import { AgentPreStep } from "./events.ts";
import {
  allDefinitionsOf,
  describeEntryOf,
  groupEntries,
  groupListLines,
  guidanceLinesOf,
  renderSignatureBlock,
  type DescribeEntry,
} from "./ptc-describe.ts";
import { latestReminderText, reminderMessage, renderReminder } from "./reminder.ts";

// 常驻签名块的幂等键。
const SIGNATURES_KEY = "tool-signatures";

// 常驻签名块的开场说明：签名怎么用、按需组怎么取（清单行不再逐行重复这句）。
const SIGNATURES_PREAMBLE =
  "`tools.*`：常驻组直接按签名调用；按需组 `describe_tool({ group })` 取签名并放行（不带 `group` 返回清单）。";

@Injectable()
export class ToolGuidance implements OnInit {
  private readonly registrations = inject(ToolRegistrations);

  private readonly scope = inject(SessionScope);

  private readonly preStep$ = new AgentPreStep();

  onInit(_ctx: Context): void {
    // 位置：本步认领的用户消息**之后**（不是列表末尾），与通道的降级条目同一个落点。
    this.preStep$.onWaterfall(async ({ agent, messages, signal }, next) => {
      const decision = await next();
      if (decision.kind !== "enter") return decision;
      // 常驻签名块是 PTC 的规则：非 PTC 会话不注入（工具是 native function calling，没有 `ToolsSdk`）。
      if (!this.scope.ptcOf(agent)) return decision;
      const body = this.signaturesOf(agent);
      if (body.length === 0) return decision;
      const text = renderReminder(body);
      if (latestReminderText(agent, SIGNATURES_KEY) === text) return decision;
      signal.throwIfAborted();
      const claimedEnd = decision.messages.findLastIndex((message) => messages.includes(message));
      return {
        ...decision,
        messages: decision.messages.toSpliced(
          claimedEnd + 1,
          0,
          reminderMessage(SIGNATURES_KEY, text),
        ),
      };
    });
  }

  // 常驻签名块的正文：常驻组（当前可见）的 TS 签名 + 按需组（全量注册项）的清单行。
  private signaturesOf(agent: Agent): string {
    // 全量注册项（unscoped ∪ 该 agent 可见层）只供判分组与清单行：不转 schema（按需组的签名不常驻）。
    const all: DescribeEntry[] = allDefinitionsOf(this.registrations, agent).map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      guidance: tool.guidance,
    }));
    const groups = groupEntries(all);
    const lookup = groupLookupOf(all);
    // 可见集是收窄之后的注册项：被模式挡掉的工具不进签名块。
    // `describe_tool` 的声明在 system 骨架里（`PTC_SDK_SKELETON`），这里不重复。
    const resident = this.registrations
      .getAll(agent)
      .filter((tool) => !isProtectedTool(tool.name))
      .filter((tool) => groups.get(lookup.get(tool.name) ?? tool.name)?.demand !== "on-demand")
      .map(describeEntryOf);
    const blocks: string[] = [];
    // ① 常驻组的 TS 签名。
    if (resident.length > 0) blocks.push(renderSignatureBlock(resident));
    // ② 常驻工具的说明（上游 `tool:*` 的 guidance 原文；原先由通道一条一条降级注入，现在并进这一条消息）。
    const guidance = guidanceLinesOf(resident);
    if (guidance.length > 0) blocks.push(["常驻工具的说明：", ...guidance].join("\n"));
    // ③ 按需组清单（MCP 的每个 server 组合并成一行 `mcp:*`）。
    const lines = groupListLines(all);
    if (lines.length > 0) blocks.push(["按需组：", ...lines].join("\n"));
    if (blocks.length === 0) return "";
    return [SIGNATURES_PREAMBLE, ...blocks].join("\n\n");
  }
}
