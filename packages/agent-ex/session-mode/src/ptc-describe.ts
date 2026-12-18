// `describe_tool`：PTC 程序里现取按需组的 d.ts 与上游 `tool:*` 原文（不把全量签名塞进 system）。
// `jsonSchemaToTs` 是**值**（契约面只出类型）：从包根（宿主值面）取。
import { jsonSchemaToTs } from "@morlay/dsh-ptc";
import { projectToolSchema } from "@morlay/dsh-agent";
import type { Agent, ToolDefinition, ToolRegistrations } from "@morlay/dsh-agent/contract";
import { isMcpToolGroup } from "@morlay/session-mode/contract";
import { renderToolKey, renderToolsDeclaration, type ToolSignature } from "./guidance/groups.ts";
import {
  groupsOf,
  sectionNameOf,
  type ToolGroupOf,
  type ToolGroupSource,
} from "./guidance/tool-groups.ts";

// 上游 `guidance` 的读面形状：`section` 与 `text`（`text` 可以是函数，按可见工具名渲染）。
export interface ToolGuidanceLike {
  readonly section?: string;
  readonly text?: string | ((available: readonly string[]) => string);
}

// 一条工具的静态描述（上游描述 + 参数/输出 schema + 它声明的那条完整 guidance）。
export interface DescribeEntry extends ToolGroupSource {
  readonly name: string;
  readonly description: string;
  readonly guidance?: ToolGuidanceLike | undefined;
  readonly parametersSchema?: unknown;
  readonly outputSchema?: unknown;
}

// 全量注册项：`getAll()`（unscoped，只有全局层）与 `getAll(agent)`（该 agent 可见层，含 agent scope 注册的工具）
// 按工具名合并去重，agent 视角优先。分组与清单都以它为输入——只看 unscoped 会把 agent scope 的工具漏掉
// （MCP 加载的工具就会既被当常驻列进签名块、清单里也列不出它那个 server 组）。
export function allDefinitionsOf(
  registrations: Pick<ToolRegistrations, "getAll">,
  agent: Agent,
): readonly ToolDefinition[] {
  const merged = new Map<string, ToolDefinition>();
  for (const tool of registrations.getAll()) merged.set(tool.name, tool);
  for (const tool of registrations.getAll(agent)) merged.set(tool.name, tool);
  return [...merged.values()];
}

// 一条工具定义 → DescribeEntry：`definition.parameters` 是 schemastery 形状，`projectToolSchema` 给出 JSON Schema，
// 才能转成真实的 TS 参数类型（而不是 `JsonValue`）。
export function describeEntryOf(definition: ToolDefinition): DescribeEntry {
  return {
    name: definition.name,
    description: definition.description ?? "",
    guidance: definition.guidance,
    parametersSchema: projectToolSchema(definition, false).parameters,
    outputSchema: definition.output?.schema,
  };
}

// 上游 `description` 的首行（不汉化）：签名 doc 与按需组清单都用它。
export function firstLineOf(text: string): string {
  return text.split("\n")[0]?.trim() ?? "";
}

// 按组归并（与常驻签名块同一套推导）。
export function groupEntries(
  entries: readonly DescribeEntry[],
): Map<string, ToolGroupOf<DescribeEntry>> {
  return groupsOf(entries);
}

function sortedByName(entries: readonly DescribeEntry[]): DescribeEntry[] {
  return [...entries].toSorted((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
}

// 输出 / 参数 schema → TS；转不了就是 `unknown`（`jsonSchemaToTs` 自己兜底）。
function schemaText(schema: unknown): string {
  return schema === undefined ? "JsonValue" : jsonSchemaToTs(schema);
}

function signatureOf(entry: DescribeEntry): ToolSignature {
  const doc = firstLineOf(entry.description ?? "");
  return {
    name: entry.name,
    args: schemaText(entry.parametersSchema),
    output: schemaText(entry.outputSchema),
    ...(doc.length === 0 ? {} : { doc }),
  };
}

// 一组成员的 TS 声明块（围栏 + 成员；名字需要引号时附索引访问提示）。
export function renderSignatureBlock(entries: readonly DescribeEntry[]): string {
  const sorted = sortedByName(entries);
  const declaration = renderToolsDeclaration(sorted.map(signatureOf));
  const hint = sorted.some((entry) => renderToolKey(entry.name) !== entry.name)
    ? '名字带引号的成员用索引访问：`tools["名字"](args)`。\n\n'
    : "";
  return `${hint}\`\`\`ts\n${declaration}\n\`\`\``;
}

// 一条按需组清单行：组名 + 组内首条工具 description 首行（常驻签名块与 `describe_tool()` 同源）。
export function groupLineOf(group: ToolGroupOf<DescribeEntry>): string {
  const first = sortedByName(group.tools)[0];
  return `- \`${group.key}\` — ${firstLineOf(first?.description ?? "")}`;
}

// 常驻工具的说明列表：一个工具一条 `- \`<name>\`：<guidance.text 原文>`（上游 `tool:*` 的 guidance 原文）。
// `text` 是函数时用**该组可见工具名**（同一 section 的成员，按名排序）调它；没有 guidance 或 text 为空的不列。
export function guidanceLinesOf(entries: readonly DescribeEntry[]): string[] {
  const lines: string[] = [];
  for (const entry of sortedByName(entries)) {
    const guidance = entry.guidance;
    const declared = guidance?.text;
    if (declared === undefined) continue;
    const available = entries
      .filter((candidate) => sectionNameOf(candidate) === sectionNameOf(entry))
      .map((candidate) => candidate.name)
      .toSorted();
    const text = (typeof declared === "function" ? declared(available) : declared).trim();
    if (text.length === 0) continue;
    lines.push(`- \`${entry.name}\`：${text}`);
  }
  return lines;
}

// 全部按需组的清单行（按组名排序）：MCP 的每个 server 组与 MCP 资源工具的 `mcp` 组聚合成一行 `mcp:*`
// （不逐个 server 列）；取签名仍按 `describe_tool({ group: "mcp:<server>" })` / `"mcp"`。
export function groupListLines(entries: readonly DescribeEntry[]): string[] {
  // `groupEntries` 已经按 A-Z 排好（MCP 在最后）；MCP 组聚合成一行 `mcp:*` 也落在最后。
  const groups = [...groupEntries(entries).values()].filter(
    (group) => group.demand === "on-demand",
  );
  const lines = groups.filter((group) => !isMcpToolGroup(group.key)).map(groupLineOf);
  if (groups.some((group) => isMcpToolGroup(group.key))) {
    lines.push("- `mcp:*` — MCP 资源（每个 server 一组）");
  }
  return lines;
}

// `describe_tool` 的执行体：不带 `group` 给按需组清单（与常驻签名块同源渲染），带 `group` 给该组的
// TS 声明块 + 组内每条工具的 `tool:<name>` section 原文。
export function describeTools(
  entries: readonly DescribeEntry[],
  group?: string,
  sectionOf: (name: string) => string | undefined = () => undefined,
): string {
  if (group === undefined) return groupListLines(entries).join("\n");
  const members = groupEntries(entries).get(group)?.tools;
  if (members === undefined) return "";
  const sorted = sortedByName(members);
  const declaration = renderSignatureBlock(sorted);
  const sections = sorted
    .map((entry) => sectionOf(entry.name)?.trim() ?? "")
    .filter((text) => text.length > 0)
    .join("\n\n");
  return sections.length === 0 ? declaration : `${declaration}\n\n${sections}`;
}

// `describe_tool` 的工具定义：PTC 程序里 `await tools.describe_tool({ group })` 取该组的 d.ts 与说明原文。
//
// **它是常驻工具**：骨架（`PTC_SDK_SKELETON`）在 system 里承诺了它，模型在程序里一定会调；
// 没注册时上游把调用当未知工具拒掉，模型只能瞎猜参数。所以 PTC 生效时必须在**该 agent 的 scope**
// 上注册它（与工具面的收窄同一个落点）。
//
// 描述留空：PTC 下工具说明不占 system，正文随 describe 结果返回。
export function describeToolDefinition(input: {
  // 全量注册项（每次调用现取：工具集可能随晚注册变化）。
  readonly entries: () => readonly DescribeEntry[];
  // 某个工具在 harness 里的说明 section 正文（`tool:<name>`）。
  readonly sectionOf: (name: string) => string | undefined;
  // 取到某一组时把它放行（按需组默认不可见，「取签名」与「能调用」必须是同一件事）。
  readonly onDescribe?: (group: string) => void;
}): ToolDefinition {
  return {
    name: "describe_tool",
    description: "",
    parameters: { group: { type: "string" } },
    output: {
      // 形状照源包：`required` 是对象级字段，不能写在属性里（上游会拒绝这种 schema）。
      schema: {
        type: "object",
        additionalProperties: false,
        properties: { text: { type: "string" } },
        required: ["text"],
      },
      render: (_args, value) => [{ type: "text", text: textOf(value) }],
    },
    async execute(args) {
      const group = groupArgumentOf(args);
      const entries = input.entries();
      if (group === undefined) return { text: describeTools(entries, undefined) };
      input.onDescribe?.(group);
      return { text: describeTools(entries, group, input.sectionOf) };
    },
  };
}

// 执行体拿到的参数：模型给的原样 JSON，只认 `{ group?: string }` 这一条（其余一律当没给）。
function groupArgumentOf(args: unknown): string | undefined {
  if (typeof args !== "object" || args === null || !("group" in args)) return undefined;
  return typeof args.group === "string" ? args.group : undefined;
}

// `output.render` 的值：schema 声明的就是 `{ text: string }`；读不到就给空串（渲染必须不抛）。
function textOf(value: unknown): string {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !("text" in value))
    return "";
  const text = value.text;
  return typeof text === "string" ? text : "";
}
