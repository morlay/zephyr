// 名单里引用整组时的写法：MCP 组直接用 `mcp:<server>`，其余加 `group:` 前缀。
//
// 纯字符串处理、两端共用（宿主半用它收口名单，浏览器半用它渲染面板的组引用），所以放契约面：
// 浏览器半够 `../contract/**` 就够，不必去够端点面（面入口纪律，见 `devkit` 的 `rules.ts` 判据 A2）。
export function groupRef(group: string): string {
  return group.startsWith("mcp:") ? group : `group:${group}`;
}

export function refGroup(ref: string): string {
  return ref.startsWith("group:") ? ref.slice("group:".length) : ref;
}

// MCP 的组（`mcp` 与 `mcp:<server>`）：清单里合并成一行 `mcp:*`，排序里永远在最后。
export function isMcpToolGroup(group: string): boolean {
  return group === "mcp" || group.startsWith("mcp:");
}

// 组的排序：普通组按 key 的 A-Z（`base` 正好在最前），MCP 组永远在最后。
export function compareGroupKeys(left: string, right: string): number {
  const leftMcp = isMcpToolGroup(left);
  const rightMcp = isMcpToolGroup(right);
  if (leftMcp !== rightMcp) return leftMcp ? 1 : -1;
  return left < right ? -1 : left > right ? 1 : 0;
}
