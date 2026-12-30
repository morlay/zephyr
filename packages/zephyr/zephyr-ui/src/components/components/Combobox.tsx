// 组合框：可打字的输入框 + 浮层选项列表（打得进字就过滤、点一项选中；`value` 为 `null` 表示未选）。
// 打开 / 关闭、过滤、走位与选中都由 `@ui-sdk/react/combobox` 绑定（输入框是 `role=combobox`，
// 列表是 `role=listbox` 的 popover）；本文件只定义样式与对外 props。
// 视觉自写（上游 `ui-primitives` 没有同名片）：外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px 描边、
// radius-md、layer-1 底），尾部展开按钮照 `SearchField.module.css` 的 `.clear`（24×24、radius-sm、hover 底）；
// 浮层材质复用上游 `MenuSurface.module.css` 的 `.surface` / `.material`（与 `Menu` 同一做法），卡片与行照
// 上游 `Menu.module.css` 的 `.list` / `.item` / `.check`。

import type { ReactNode } from "react";
import surfaceCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/MenuSurface.module.css";
import {
  Combobox as UiCombobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxItemText,
  ComboboxList,
  ComboboxTrigger,
} from "@ui-sdk/react/combobox";
import { classes } from "../classes.ts";
import { IconCheckOutlineRegular, IconChevronDownOutlineRegular } from "../icons/icons.tsx";
import css from "./Combobox.module.css";

/** `Combobox` 的一个选项。 */
export interface ComboboxOption {
  /** 选中这一项时调用方拿到的值。 */
  value: string;
  /** 本地化的选项名（输入框选中后显示它，列表里也显示它）。 */
  label: string;
  /** 这一项是否拒绝选中。 */
  disabled?: boolean | undefined;
}

export interface ComboboxProps {
  /** 当前选中的值；`null` 表示未选。控件完全受控。 */
  value: string | null;
  /** 请求的下一个值（选中一项或清空）。 */
  onChange: (next: string | null) => void;
  /** 按显示顺序排的选项。 */
  options: readonly ComboboxOption[];
  /** 输入框的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 尾部展开 / 收起按钮的无障碍名（本地化）。 */
  toggleLabel: string;
  /** 没有一项匹配时列表里的提示（本地化）。 */
  emptyLabel: string;
  /** 空时的提示。 */
  placeholder?: string | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个可打字的组合框。
 * @param props - 当前值、选项清单、回调与无障碍 / 提示文案。
 * @returns 输入框与（打开时的）浮层列表。
 */
export function Combobox({
  value,
  onChange,
  options,
  label,
  toggleLabel,
  emptyLabel,
  placeholder,
  disabled = false,
  className,
}: ComboboxProps): ReactNode {
  return (
    <UiCombobox
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      disabled={disabled}
    >
      <div
        data-role="combobox"
        data-disabled={disabled ? "" : undefined}
        className={classes(css.root, className)}
      >
        <ComboboxInput
          aria-label={label}
          {...(placeholder === undefined ? {} : { placeholder })}
          className={classes(css.input)}
        />
        <ComboboxTrigger aria-label={toggleLabel} className={classes(css.toggle)}>
          <IconChevronDownOutlineRegular />
        </ComboboxTrigger>
      </div>
      <ComboboxContent
        data-role="combobox-content"
        className={classes(surfaceCss.surface, css.content)}
      >
        <div aria-hidden="true" className={surfaceCss.material} />
        <ComboboxList className={classes(css.list)}>
          {options.map((option) => (
            <ComboboxItem
              key={option.value}
              value={option.value}
              label={option.label}
              disabled={option.disabled === true}
              data-role="combobox-item"
              className={classes(css.item)}
            >
              <ComboboxItemText className={classes(css.itemLabel)}>{option.label}</ComboboxItemText>
              <ComboboxItemIndicator className={classes(css.check)}>
                <IconCheckOutlineRegular size={14} />
              </ComboboxItemIndicator>
            </ComboboxItem>
          ))}
        </ComboboxList>
        <ComboboxEmpty className={classes(css.empty)}>{emptyLabel}</ComboboxEmpty>
      </ComboboxContent>
    </UiCombobox>
  );
}
