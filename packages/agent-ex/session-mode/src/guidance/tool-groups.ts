// 工具的组归属：**上游 `guidance.section`、一小张手工表与工具名前缀**，不维护完整组表。
//
// 规范（ADR 20261217）：`tool:<name>` → `<name>`（`tool:subagent` → `subagent`）、`mcp:<server>:tools` → `mcp:<server>`；
// 没有 `guidance` 的工具兜底 `tool:<name>`，MCP 的 `mcp__<server>__<tool>` 归 `mcp:<server>`，MCP 资源工具
// （`list_mcp_resources` / `read_mcp_resource` 等）跟随 `mcp:*` 归 `mcp`。
// 上游没给共享 section 的协作工具（`list_agents` / `interrupt_agent` 等）由 `MANUAL_GROUPS` 归到 `subagent`。
// 其余没进显式共享 section 的单工具组再有**同前缀 ≥ 2 个工具**（前缀 = 去掉最后一段，如 `timeline_tree` → `timeline`、
// `user_terminal_list` → `user_terminal`）时归成一组；落单的工具（前缀组不足 2 个的）合并进 `base` 常驻组。
// 组内工具数 > 1 或 MCP 的组是按需组，其余（含 `base`）是常驻组。
//
// 组引用（`groupRef` / `refGroup`）**不在这里转出**：它们的 home 是契约面
// （`@morlay/session-mode/contract` 的 `tool-group-ref.ts`），两端都从那个出口取。在这里再转一次就是
// 同一批符号的第二个 home，包根出口会报 namespace 冲突。这里只 import 自己用。
import { compareGroupKeys, isMcpToolGroup, refGroup } from "@morlay/session-mode/contract";

// 分组推导只需要工具名与它声明的那条 `guidance.section`。
export interface ToolGroupSource {
  readonly name: string;
  readonly guidance?: { readonly section?: string } | undefined;
}

// 注入方式：常驻组的签名进常驻签名块；按需组只列一行清单，`describe_tool({ group })` 取签名并放行。
export type ToolGroupDemand = "resident" | "on-demand";

export interface ToolGroupOf<T extends ToolGroupSource = ToolGroupSource> {
  readonly key: string;
  readonly tools: readonly T[];
  readonly demand: ToolGroupDemand;
}

const TOOL_SECTION_PREFIX = "tool:";
const MCP_SECTION_PREFIX = "mcp:";
const MCP_SECTION_SUFFIX = ":tools";

// MCP 资源工具（`list_mcp_resources` / `list_mcp_resource_templates` / `read_mcp_resource`）的组 key：
// 它们不属于某个 server，跟随清单里合并的那一行 `mcp:*`（组名 `mcp`）。
const MCP_RESOURCE_GROUP = "mcp";

// 手工归属表：上游没给共享 section、又该并进某个用途组的工具（只写推不出来的那几条；值是组 key，`base` 是落单常驻组）。
// MCP 相关（`mcp__<server>__<tool>` 与 MCP 资源工具）由名字规则自动跟随 `mcp:*`，不进这张表。
const MANUAL_GROUPS: Readonly<Record<string, string>> = {
  // 子代理 / 协作一族（`tool:subagent` 的 section 之外的成员）。
  subagent: "subagent",
  subagent_fork: "subagent",
  list_subagent_models: "subagent",
  workflow: "subagent",
  send_message: "subagent",
  list_agents: "subagent",
  wait_agent: "subagent",
  interrupt_agent: "subagent",
  team_task_create: "subagent",
  team_task_list: "subagent",
  team_task_get: "subagent",
  team_task_update: "subagent",
  // 后台作业三件：不单独成 `job` 组，落单归 `base`（常驻）。
  job_list: "base",
  job_output: "base",
  job_kill: "base",
};

// MCP 工具名 `mcp__<server>__<tool>` → `mcp:<server>`；不是 MCP 名字给 `undefined`。
function mcpGroupOfName(name: string): string | undefined {
  if (!name.startsWith("mcp__")) return undefined;
  const rest = name.slice("mcp__".length);
  const separator = rest.indexOf("__");
  return separator > 0 ? `${MCP_SECTION_PREFIX}${rest.slice(0, separator)}` : undefined;
}

// 工具的说明 section 名：上游 `guidance.section`，没声明就是 `tool:<name>`（与上游 `tools.register` 同一条规则）。
export function sectionNameOf(tool: ToolGroupSource): string {
  return tool.guidance?.section ?? `${TOOL_SECTION_PREFIX}${tool.name}`;
}

// 工具所属的组 key：section 规范化（`tool:<x>` → `<x>`、`mcp:<server>:tools` → `mcp:<server>`）；
// 没有 guidance 的 MCP 工具按名字归到它那个 server 的组。
export function groupKeyOf(tool: ToolGroupSource): string {
  const manual = MANUAL_GROUPS[tool.name];
  if (manual !== undefined) return manual;
  const section = tool.guidance?.section;
  if (section === undefined) {
    const mcp = mcpGroupOfName(tool.name);
    if (mcp !== undefined) return mcp;
    if (tool.name.includes("_mcp_")) return MCP_RESOURCE_GROUP;
    return tool.name;
  }
  if (section.startsWith(TOOL_SECTION_PREFIX)) return section.slice(TOOL_SECTION_PREFIX.length);
  if (section.startsWith(MCP_SECTION_PREFIX) && section.endsWith(MCP_SECTION_SUFFIX)) {
    return section.slice(0, -MCP_SECTION_SUFFIX.length);
  }
  return section;
}

// 落单工具的常驻组 key：没进显式组、MCP 组、手工表或前缀组的工具都并进它。
export const BASE_TOOL_GROUP = "base";

// 工具名的前缀（去掉最后一段）：`timeline_tree` → `timeline`、`user_terminal_list` → `user_terminal`；
// 名字里没有 `_` 或以下划线开头给 `undefined`。
function prefixOfName(name: string): string | undefined {
  const index = name.lastIndexOf("_");
  return index > 0 ? name.slice(0, index) : undefined;
}

// 全部组：key → { key, tools, demand }（按首条工具的出现顺序）。
//
// 三步：① 按 section 归组；② 对**单工具、非 MCP** 的组做前缀归并（同前缀 ≥ 2 才成组，key 用前缀；
// 前缀已是某个显式组的 key 就并进那一组）；③ 剩下的单工具组（落单）全部并进 `other` 常驻组。
export function groupsOf<T extends ToolGroupSource>(
  tools: readonly T[],
): Map<string, ToolGroupOf<T>> {
  const buckets = new Map<string, T[]>();
  for (const tool of tools) {
    const key = groupKeyOf(tool);
    const bucket = buckets.get(key);
    if (bucket === undefined) buckets.set(key, [tool]);
    else bucket.push(tool);
  }
  // 前缀 → 参与归并的单工具组 key（同前缀 ≥ 2 才成组）。
  const byPrefix = new Map<string, string[]>();
  for (const [key, members] of buckets) {
    if (members.length > 1 || key.startsWith(MCP_SECTION_PREFIX)) continue;
    const prefix = prefixOfName(members[0]?.name ?? "");
    if (prefix === undefined) continue;
    const keys = byPrefix.get(prefix) ?? [];
    keys.push(key);
    byPrefix.set(prefix, keys);
  }
  for (const [prefix, keys] of byPrefix) {
    if (keys.length < 2) continue;
    const merged: T[] = [];
    for (const key of keys) {
      const members = buckets.get(key);
      if (members === undefined) continue;
      buckets.delete(key);
      merged.push(...members);
    }
    const existing = buckets.get(prefix);
    if (existing === undefined) buckets.set(prefix, merged);
    else existing.push(...merged);
  }
  // 落单（还是单工具的）合并进 `base` 常驻组。
  const leftoverKeys: string[] = [];
  for (const [key, members] of buckets) {
    if (members.length > 1 || isMcpToolGroup(key)) continue;
    leftoverKeys.push(key);
  }
  const leftovers: T[] = [];
  for (const key of leftoverKeys) {
    const members = buckets.get(key);
    if (members === undefined) continue;
    buckets.delete(key);
    leftovers.push(...members);
  }
  if (leftovers.length > 0) {
    const base = buckets.get(BASE_TOOL_GROUP);
    if (base === undefined) buckets.set(BASE_TOOL_GROUP, leftovers);
    else base.push(...leftovers);
  }
  const groups = new Map<string, ToolGroupOf<T>>();
  for (const [key, members] of buckets) {
    const demand: ToolGroupDemand =
      key !== BASE_TOOL_GROUP && (members.length > 1 || isMcpToolGroup(key))
        ? "on-demand"
        : "resident";
    groups.set(key, { key, tools: members, demand });
  }
  // 输出顺序：普通组 A-Z（`base` 在最前），MCP 组永远在最后。
  return new Map(
    [...groups.values()]
      .toSorted((left, right) => compareGroupKeys(left.key, right.key))
      .map((group) => [group.key, group] as const),
  );
}

// 未注册的名单名字（配置里点名但当前没注册的工具）→ 它所在的组：手工表与 MCP 名字规则可判，其余归 `base`。
export function groupOfName(name: string): string {
  const manual = MANUAL_GROUPS[name];
  if (manual !== undefined) return manual;
  const mcp = mcpGroupOfName(name);
  if (mcp !== undefined) return mcp;
  if (name.includes("_mcp_")) return MCP_RESOURCE_GROUP;
  return BASE_TOOL_GROUP;
}

// 工具名 → 所属组 key（前缀归并后的结果；单工具函数 `groupKeyOf` 给不了这个）。
export function groupLookupOf(tools: readonly ToolGroupSource[]): Map<string, string> {
  const lookup = new Map<string, string>();
  for (const group of groupsOf(tools).values()) {
    for (const tool of group.tools) lookup.set(tool.name, group.key);
  }
  return lookup;
}

// 按需组的全部 section 名：PTC 下这些 section 不进 system，随 `describe_tool({ group })` 返回。
export function onDemandSectionsOf(tools: readonly ToolGroupSource[]): ReadonlySet<string> {
  const sections = new Set<string>();
  for (const group of groupsOf(tools).values()) {
    if (group.demand !== "on-demand") continue;
    for (const tool of group.tools) sections.add(sectionNameOf(tool));
  }
  return sections;
}

// 名单是否命中这个工具：写具体 id，或写它所属的组（`group:<key>` / `mcp:<server>`）。
export function deniedByList(deny: readonly string[], id: string, group?: string): boolean {
  return deny.some(
    (ref) =>
      ref === id ||
      (group !== undefined &&
        (ref.startsWith("group:") || ref.startsWith("mcp:")) &&
        refGroup(ref) === group),
  );
}

// 组 key → 显示名（面板的分组标题）：MCP 带上 server 名，其余就是 key 本身。
export function groupLabelOf(group: string): string {
  if (group === MCP_RESOURCE_GROUP) return "MCP";
  return group.startsWith(MCP_SECTION_PREFIX)
    ? `MCP · ${group.slice(MCP_SECTION_PREFIX.length)}`
    : group;
}

// PTC 的入口工具名：模型面收窄成一条时，正文的可见判据要给它豁免（它不在注册表里）。
export const RUN_CODE_NAME = "run_code";

// PTC 的信号：只有 PTC 执行器注册这条 section（装配期唯一能看到的证据）。
export const PTC_ONLY_SECTION = "tools:ptc-only";

// 不可被开关收窄的工具：`run_code` 是 PTC 的入口，`describe_tool` 是它取签名的手段。
export const PROTECTED_TOOLS: ReadonlySet<string> = new Set([RUN_CODE_NAME, "describe_tool"]);

export function isProtectedTool(name: string): boolean {
  return PROTECTED_TOOLS.has(name);
}
