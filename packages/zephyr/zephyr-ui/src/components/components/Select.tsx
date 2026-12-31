// 下拉选择：触发按钮 + 浮层列表里选一项（`value` 为 `null` 表示未选，由调用方持有）。
// 打开 / 关闭、走位、搜索与选中都由 `@ui-sdk/react/select` 绑定（触发是 `role=combobox` 的按钮，
// 列表是 `role=listbox` 的 popover）；本文件只定义样式与对外 props。
// 视觉在 `Select.css.ts`（slotsRecipe 的 open / disabled / placeholder 变体）+ `Menu.css.ts` 的行档
// （menuItemRecipe / menuItemLabelStyle / menuCheckStyle）+ `surface.css.ts` 的浮层材质。

import type { ReactNode } from "react";
import {
  Select as UiSelect,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectList,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { classes } from "../classes.ts";
import { Check, ChevronDown } from "../icons/icons.tsx";
import { menuCheckStyle, menuItemLabelStyle, menuItemRecipe } from "./Menu.css.ts";
import { selectChevronStyle, selectListStyle, selectRecipe } from "./Select.css.ts";
import { surfaceMaterialStyle, surfaceRecipe } from "./surface.css.ts";

/** `Select` 的一个选项。 */
export interface SelectOption {
  /** 选中这一项时调用方拿到的值。 */
  value: string;
  /** 本地化的选项名（列表里显示的文字，也是触发按钮显示的当前值）。 */
  label: string;
  /** 这一项是否拒绝选中。 */
  disabled?: boolean | undefined;
}

export interface SelectProps {
  /** 当前选中的值；`null` 表示未选。控件完全受控。 */
  value: string | null;
  /** 请求的下一个值（选中一项或清空）。 */
  onChange: (next: string | null) => void;
  /** 按显示顺序排的选项。 */
  options: readonly SelectOption[];
  /** 触发按钮的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 未选时触发按钮上的提示。 */
  placeholder?: string | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个下拉选择。
 * @param props - 当前值、选项清单、回调与无障碍名。
 * @returns 触发按钮与（打开时的）浮层列表。
 */
export function Select({
  value,
  onChange,
  options,
  label,
  placeholder,
  disabled = false,
  className,
}: SelectProps): ReactNode {
  return (
    <UiSelect
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      disabled={disabled}
    >
      <SelectTrigger
        aria-label={label}
        data-role="select"
        className={(state) =>
          classes(
            selectRecipe({
              open: state.open,
              disabled: state.disabled,
              placeholder: state.placeholder,
            }).trigger,
            className,
          )
        }
      >
        <SelectValue
          className={selectRecipe().value}
          {...(placeholder === undefined ? {} : { placeholder })}
        />
        <ChevronDown
          size={14}
          strokeWidth={1.5}
          aria-hidden="true"
          className={selectChevronStyle}
        />
      </SelectTrigger>
      <SelectContent
        data-role="select-content"
        className={classes(surfaceRecipe(), selectRecipe().content)}
      >
        <div aria-hidden="true" className={surfaceMaterialStyle} />
        <SelectList className={selectListStyle}>
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              label={option.label}
              disabled={option.disabled === true}
              data-role="select-item"
              className={(state) =>
                menuItemRecipe({ highlighted: state.highlighted, disabled: state.disabled })
              }
            >
              <SelectItemText className={menuItemLabelStyle}>{option.label}</SelectItemText>
              <SelectItemIndicator className={menuCheckStyle}>
                <Check size={14} strokeWidth={1.5} aria-hidden="true" />
              </SelectItemIndicator>
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </UiSelect>
  );
}
