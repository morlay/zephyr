// 布局壳的侧栏切换快捷键：`sidebar.left.toggle`（与上游 `ui-layout` 同一个命令 id、同一套缺省绑键与放行语义）。
//
// 上游的 `apply` 里注册了它，重写布局壳（票 10）时没搬——这一票补上：`page` / `editable` 区域生效，
// 弹层不是 `sidebar` 时放行（`pass`），否则 `handled` 并调 `toggleSidebar()`。
import type { ShortcutCommand, ShortcutContext } from "@deepseek-ai/dsh-client-shortcuts/client";
import { ShortcutCommandIdOf } from "@morlay/zephyr-ui/contract";

/** 侧栏切换命令的 id（与上游同一个字符串）。 */
export const SIDEBAR_TOGGLE_COMMAND = "sidebar.left.toggle";

/** 各平台档位的缺省绑键（照上游 `ui-layout` 那一份：桌面三个 + Web 两个；Web linux 不给）。 */
const SIDEBAR_TOGGLE_DEFAULTS: ShortcutCommand["defaults"] = {
  "desktop:macos": { code: "KeyB", modifiers: ["primary"] },
  "desktop:windows": { code: "KeyB", modifiers: ["primary"] },
  "desktop:linux": { code: "KeyB", modifiers: ["primary"] },
  "web:macos": { code: "KeyB", modifiers: ["primary", "alt"] },
  "web:windows": { code: "KeyB", modifiers: ["primary", "alt"] },
};

/** `sidebar.left.toggle` 命令要的那两样。 */
export interface SidebarToggleCommandOptions {
  /** 命令显示名（布局行的 `shortcuts.layout` 字典的 `toggle` 键）。 */
  readonly label: () => string;
  /** 处理时做什么（布局行给 `toggleSidebar()`）。 */
  readonly run: () => void;
}

/**
 * 造 `sidebar.left.toggle` 的命令声明。
 *
 * `resolve` 的语义与上游一致：弹层存在且不是 `sidebar` → `pass`（不抢键）；否则 `handled` 并 `run`。
 * @param options - 显示名与处理动作。
 * @returns 命令声明。
 */
export function sidebarToggleCommand(options: SidebarToggleCommandOptions): ShortcutCommand {
  return {
    id: ShortcutCommandIdOf(SIDEBAR_TOGGLE_COMMAND),
    label: options.label,
    aliases: ["sidebar", "toggle left sidebar"],
    defaults: SIDEBAR_TOGGLE_DEFAULTS,
    regions: ["page", "editable"],
    modals: ["sidebar"],
    resolve: (context: ShortcutContext): ReturnType<ShortcutCommand["resolve"]> =>
      context.modal !== null && context.modal !== "sidebar"
        ? { status: "pass" }
        : { status: "handled", run: options.run },
  };
}
