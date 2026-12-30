// 下拉选择：触发按钮 + 浮层列表里选一项（`value` 为 `null` 表示未选，由调用方持有）。
// 打开 / 关闭、走位、搜索与选中都由 `@ui-sdk/react/select` 绑定（触发是 `role=combobox` 的按钮，
// 列表是 `role=listbox` 的 popover）；本文件只定义样式与对外 props。
// 视觉自写（上游 `ui-primitives` 没有同名片）：浮层材质直接吃上游 `MenuSurface.module.css` 的 `.surface` /
// `.material`（与 `Menu` 同一做法）；触发按钮外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px 描边、
// radius-md、layer-1 底），卡片与行照上游 `Menu.module.css` 的 `.list` / `.item` / `.check`（34px 行高、
// 6 8 内距、13/20、radius-md、hover 底、禁用 0.4、行尾勾）。

import type { ReactNode } from "react";
import surfaceCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/MenuSurface.module.css";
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
import { IconCheckOutlineRegular, IconChevronDownOutlineRegular } from "../icons/icons.tsx";
import css from "./Select.module.css";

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
        className={classes(css.trigger, className)}
      >
        <SelectValue
          className={classes(css.value)}
          {...(placeholder === undefined ? {} : { placeholder })}
        />
        <IconChevronDownOutlineRegular className={classes(css.chevron)} />
      </SelectTrigger>
      <SelectContent
        data-role="select-content"
        className={classes(surfaceCss.surface, css.content)}
      >
        <div aria-hidden="true" className={surfaceCss.material} />
        <SelectList className={classes(css.list)}>
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              label={option.label}
              disabled={option.disabled === true}
              data-role="select-item"
              className={classes(css.item)}
            >
              <SelectItemText className={classes(css.itemLabel)}>{option.label}</SelectItemText>
              <SelectItemIndicator className={classes(css.check)}>
                <IconCheckOutlineRegular size={14} />
              </SelectItemIndicator>
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </UiSelect>
  );
}
