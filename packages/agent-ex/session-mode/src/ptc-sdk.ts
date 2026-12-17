// PTC 的 SDK 说明：**不**把全部工具铺成一张大表（工具一变、system 前缀就变）。
//
// - system 里只放常量骨架：`interface ToolsSdk`（只有 `describe_tool`）+ `declare const tools: ToolsSdk`；
// - 常驻组的签名由常驻签名块（按步消息）送达，按需组的签名与上游说明通过 `describe_tool({ group })` 现取。
import { TOOLS_SDK_INTERFACE } from "./guidance/groups.ts";
import { onDemandSectionsOf, type ToolGroupSource } from "./guidance/tool-groups.ts";

// 稳定的 system 骨架：字节不随工具集变化（没有组名联合，也没有具体工具）。
export const PTC_SDK_SKELETON = [
  '在 `run_code` 写的程序里调用工具：`await tools.name(args)`；名字带引号的成员用索引访问（`tools["名字"](args)`）。**常驻组**的签名见后面的 `<system-reminder>`；其余组用 `describe_tool({ group })` 现取（不带 `group` 返回按需组清单）：',
  "",
  "```ts",
  "declare global {",
  `  interface ${TOOLS_SDK_INTERFACE} {`,
  "    describe_tool(args: { group?: string }): Promise<{ text?: string }>",
  "  }",
  `  const tools: ${TOOLS_SDK_INTERFACE}`,
  "}",
  "```",
].join("\n");

// 一次 PTC 装配对本步 section 的改写：按 section 名把 `tools:sdk` 换成常量骨架，并丢掉按需组的 `tool:*`
// section（它们随 `describe_tool({ group })` 返回）；不可见的 section 已由收口的 `keepSection` 滤掉。
export function ptcSections<T extends { readonly name: string; readonly text: string }>(
  sections: readonly T[],
  definitions: readonly ToolGroupSource[],
): readonly T[] {
  const onDemand = onDemandSectionsOf(definitions);
  const keep = (name: string): boolean => !name.startsWith("tool:") || !onDemand.has(name);
  return sections
    .filter((section) => keep(section.name))
    .map((section) =>
      section.name === "tools:sdk" ? { ...section, text: PTC_SDK_SKELETON } : section,
    );
}
