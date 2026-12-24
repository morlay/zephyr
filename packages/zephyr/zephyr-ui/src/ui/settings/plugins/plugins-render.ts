// `plugins.item` 的渲染面：位置由布局那一条（`main` 的 children）声明，渲染授权只给 `main` 的条目——
// 设置页的 `main` 条目（`SettingsPageSeat`）持有它，经这个 context 交给设置页里的「插件」分节。
import { createContext } from "react";
import type { ReactNode } from "react";

/** 渲染一个 `plugins.item` 条目（`view` 决定一行说明还是一页表单；`only` 选条目）。 */
export type PluginsItemRender = (
  owner: { readonly view: "summary" | "page" },
  opts?: { readonly only?: string },
) => ReactNode;

/** 设置页 `main` 条目的 `plugins.item` 渲染面；不在设置页里时是 `undefined`。 */
export const PluginsItemRenderContext = createContext<PluginsItemRender | undefined>(undefined);
