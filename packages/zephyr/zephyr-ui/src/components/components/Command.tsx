// 指令面板：搜索框 + 始终打开的指令列表（打字过滤、上下键走位、Enter 或点击执行）。
// 查询、过滤、高亮、分页与执行都由 `@ui-sdk/react/command` 绑定（根是 `data-slot="command"` 的 div，
// 行是 `role=option`）；本文件只定义样式与对外 props。
// 视觉自写（上游 `ui-primitives` 没有同名片）：卡片与行照上游 `Menu.module.css` 的 `.list` / `.item` /
// `.itemLabel` / `.shortcut`（34px 行高、6 8 内距、13/20、radius-md、hover 底、11/16 快捷键档），
// 搜索框照 `SearchField.module.css` 的底边分隔（0.5px `--dsw-alias-border-l2`）。

import type { ReactNode } from "react";
import {
  Command as UiCommand,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandItemText,
  CommandList,
  CommandShortcut,
} from "@ui-sdk/react/command";
import { classes } from "../classes.ts";
import { commandRecipe } from "./Command.css.ts";
import { menuItemLabelStyle } from "./Menu.css.ts";

/** `Command` 的一条指令。 */
export interface CommandEntry {
  /** 执行时传给 `onAction` 的值。 */
  value: string;
  /** 本地化的指令名（也是搜索匹配的文字）。 */
  label: string;
  /** 快捷键（平台记法，如 `mod+k`）；给 `CommandShortcut` 格式化显示。 */
  shortcut?: string | undefined;
  /** 这一条是否跳过（不可运行、不可高亮）。 */
  disabled?: boolean | undefined;
}

export interface CommandProps {
  /** 按显示顺序排的指令。 */
  commands: readonly CommandEntry[];
  /** 运行一条指令（点击或 Enter）。 */
  onAction: (value: string) => void;
  /** 搜索框的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 没有一条匹配时的提示（本地化）。 */
  emptyLabel: string;
  /** 搜索框空时的提示。 */
  placeholder?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个指令面板。
 * @param props - 指令清单、执行回调与无障碍 / 提示文案。
 * @returns 搜索框与指令列表。
 */
export function Command({
  commands,
  onAction,
  label,
  emptyLabel,
  placeholder,
  className,
}: CommandProps): ReactNode {
  return (
    <UiCommand
      onAction={(value) => {
        onAction(value);
      }}
      data-role="command"
      className={classes(commandRecipe().root, className)}
    >
      <CommandInput
        aria-label={label}
        {...(placeholder === undefined ? {} : { placeholder })}
        className={classes(commandRecipe().input)}
      />
      <CommandList className={classes(commandRecipe().list)}>
        {commands.map((command) => (
          <CommandItem
            key={command.value}
            value={command.value}
            label={command.label}
            {...(command.shortcut === undefined ? {} : { shortcut: command.shortcut })}
            disabled={command.disabled === true}
            data-role="command-item"
            className={(state) => classes(commandRecipe(state).item)}
          >
            <CommandItemText className={menuItemLabelStyle}>{command.label}</CommandItemText>
            {command.shortcut === undefined ? null : (
              <CommandShortcut className={classes(commandRecipe().shortcut)} />
            )}
          </CommandItem>
        ))}
      </CommandList>
      <CommandEmpty className={classes(commandRecipe().empty)}>{emptyLabel}</CommandEmpty>
    </UiCommand>
  );
}
