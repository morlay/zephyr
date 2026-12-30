// 插件域的解码：`plugin:list` 未选中、`plugin:<条目 id>` 内置条目、`plugin:<分组 id>:<条目 id>` 追加分组的一条。
import type { PluginsExtraGroup } from "./plugins-groups.ts";

/** 当前域选中的是什么：未选中 / 内置条目 / 追加分组的一条。 */
export type PluginsSelection =
  | { readonly kind: "none" }
  | { readonly kind: "item"; readonly id: string }
  | { readonly kind: "group"; readonly groupId: string; readonly entryId: string };

/**
 * 把域解成选中项。
 * @param domain - 地址里的域。
 * @param groups - 追加分组（按登记顺序）。
 * @returns 选中项。
 */
export function selectionOf(
  domain: string,
  groups: readonly PluginsExtraGroup[],
): PluginsSelection {
  if (!domain.startsWith("plugin:")) return { kind: "none" };
  const rest = domain.slice("plugin:".length);
  if (rest === "" || rest === "list") return { kind: "none" };
  for (const group of groups) {
    const prefix = `${group.id}:`;
    if (rest.startsWith(prefix)) {
      return { kind: "group", groupId: group.id, entryId: rest.slice(prefix.length) };
    }
  }
  return { kind: "item", id: rest };
}
