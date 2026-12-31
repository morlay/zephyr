// 自动补全：文本输入框 + 建议浮层（文本即值：选中一条建议把文本填成它，`value` 由调用方持有）。
// 打开 / 关闭、过滤、走位与选中都由 `@ui-sdk/react/autocomplete` 绑定（输入框是 `role=combobox`，
// 建议列表是 `role=listbox` 的 popover）；本文件只定义样式与对外 props。
// 视觉在 `Autocomplete.css.ts`（slotsRecipe 的 `disabled` 变体吃 input part state）+ `Menu.css.ts` 的行档 +
// `surface.css.ts` 的浮层材质。

import type { ReactNode } from "react";
import {
  Autocomplete as UiAutocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteItemText,
  AutocompleteList,
  AutocompleteTrigger,
} from "@ui-sdk/react/autocomplete";
import { classes } from "../classes.ts";
import { ChevronDown } from "../icons/icons.tsx";
import {
  autocompleteEmptyStyle,
  autocompleteListStyle,
  autocompleteRecipe,
  autocompleteRootStyle,
  autocompleteToggleStyle,
} from "./Autocomplete.css.ts";
import { menuItemLabelStyle, menuItemRecipe } from "./Menu.css.ts";
import { surfaceMaterialStyle, surfaceRecipe } from "./surface.css.ts";

export interface AutocompleteProps {
  /** 当前文本；控件完全受控。 */
  value: string;
  /** 请求的下一个文本（打字、选中一条建议或清空）。 */
  onChange: (next: string) => void;
  /** 按显示顺序排的建议（本地化的文本）。 */
  suggestions: readonly string[];
  /** 输入框的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 尾部展开 / 收起按钮的无障碍名（本地化）。 */
  toggleLabel: string;
  /** 没有一条建议匹配时浮层里的提示（本地化）。 */
  emptyLabel: string;
  /** 空时的提示。 */
  placeholder?: string | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个自动补全输入框。
 * @param props - 当前文本、建议清单、回调与无障碍 / 提示文案。
 * @returns 输入框与（打开时的）建议浮层。
 */
export function Autocomplete({
  value,
  onChange,
  suggestions,
  label,
  toggleLabel,
  emptyLabel,
  placeholder,
  disabled = false,
  className,
}: AutocompleteProps): ReactNode {
  return (
    <UiAutocomplete
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      disabled={disabled}
    >
      <div
        data-role="autocomplete"
        data-disabled={disabled ? "" : undefined}
        className={classes(autocompleteRootStyle, className)}
      >
        <AutocompleteInput
          aria-label={label}
          {...(placeholder === undefined ? {} : { placeholder })}
          className={(state) => autocompleteRecipe({ disabled: state.disabled }).input}
        />
        <AutocompleteTrigger aria-label={toggleLabel} className={autocompleteToggleStyle}>
          <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
        </AutocompleteTrigger>
      </div>
      <AutocompleteContent
        data-role="autocomplete-content"
        className={classes(surfaceRecipe(), autocompleteRecipe().content)}
      >
        <div aria-hidden="true" className={surfaceMaterialStyle} />
        <AutocompleteList className={autocompleteListStyle}>
          {suggestions.map((suggestion) => (
            <AutocompleteItem
              key={suggestion}
              value={suggestion}
              label={suggestion}
              data-role="autocomplete-item"
              className={(state) =>
                menuItemRecipe({ highlighted: state.highlighted, disabled: state.disabled })
              }
            >
              <AutocompleteItemText className={menuItemLabelStyle}>
                {suggestion}
              </AutocompleteItemText>
            </AutocompleteItem>
          ))}
        </AutocompleteList>
        <AutocompleteEmpty className={autocompleteEmptyStyle}>{emptyLabel}</AutocompleteEmpty>
      </AutocompleteContent>
    </UiAutocomplete>
  );
}
