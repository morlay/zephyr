// 列表框：始终可见的一组选项里选一项（`value` 为 `null` 表示未选，由调用方持有）。
// 选中、方向键、roving tabindex 与表单语义都由 `@ui-sdk/react/listbox` 绑定（根是 `role=listbox`，
// 项是 `role=option`）；本文件只定义样式与对外 props。
// 视觉自写（上游 `ui-primitives` 没有同名片）：卡片与行照上游 `Menu.module.css` 的 `.list` / `.item` /
// `.check`（34px 行高、6 8 内距、13/20、radius-md、hover 底、禁用 0.4、行尾勾），卡片底座照本包
// `ListGroup.module.css` 的卡片（`--dsw-radius-lg` 圆角）。

import type { ReactNode } from "react";
import { Listbox as UiListbox, ListboxItem, ListboxItemIndicator } from "@ui-sdk/react/listbox";
import { classes } from "../classes.ts";
import { Check } from "../icons/icons.tsx";
import { listboxRecipe } from "./Listbox.css.ts";
import { menuCheckStyle, menuItemLabelStyle, menuItemRecipe } from "./Menu.css.ts";

/** `Listbox` 的一个选项。 */
export interface ListboxOption {
  /** 选中这一项时调用方拿到的值。 */
  value: string;
  /** 本地化的选项名。 */
  label: string;
  /** 这一项是否拒绝选中。 */
  disabled?: boolean | undefined;
}

export interface ListboxProps {
  /** 当前选中的值；`null` 表示未选。控件完全受控。 */
  value: string | null;
  /** 请求的下一个值（选中一项或清空）。 */
  onChange: (next: string | null) => void;
  /** 按显示顺序排的选项。 */
  options: readonly ListboxOption[];
  /** 这一组选项的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个始终可见的列表框。
 * @param props - 当前值、选项清单、回调与无障碍名。
 * @returns 列表框。
 */
export function Listbox({
  value,
  onChange,
  options,
  label,
  disabled = false,
  className,
}: ListboxProps): ReactNode {
  return (
    <UiListbox
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      disabled={disabled}
      aria-label={label}
      data-role="listbox"
      className={(state) => classes(listboxRecipe({ disabled: state.disabled }), className)}
    >
      {options.map((option) => (
        <ListboxItem
          key={option.value}
          value={option.value}
          label={option.label}
          disabled={option.disabled === true}
          data-role="listbox-item"
          className={(state) =>
            classes(menuItemRecipe({ highlighted: state.highlighted, disabled: state.disabled }))
          }
        >
          <span className={menuItemLabelStyle}>{option.label}</span>
          <ListboxItemIndicator className={menuCheckStyle}>
            <Check size={14} strokeWidth={1.5} aria-hidden="true" />
          </ListboxItemIndicator>
        </ListboxItem>
      ))}
    </UiListbox>
  );
}
