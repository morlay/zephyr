// 自动补全：文本输入框 + 建议浮层（文本即值：选中一条建议把文本填成它，`value` 由调用方持有）。
// 打开 / 关闭、过滤、走位与选中都由 `@ui-sdk/react/autocomplete` 绑定（输入框是 `role=combobox`，
// 建议列表是 `role=listbox` 的 popover）；本文件只定义样式与对外 props。
// 视觉自写（上游 `ui-primitives` 没有同名片）：外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px 描边、
// radius-md、layer-1 底），尾部展开按钮照 `SearchField.module.css` 的 `.clear`（24×24、radius-sm、hover 底）；
// 浮层材质复用上游 `MenuSurface.module.css` 的 `.surface` / `.material`（与 `Menu` 同一做法），卡片与行照
// 上游 `Menu.module.css` 的 `.list` / `.item`（匹配到的片段是 `<mark>`，用主色文字标出、不铺底）。

import type { ReactNode } from "react";
import surfaceCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/MenuSurface.module.css";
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
import { IconChevronDownOutlineRegular } from "../icons/icons.tsx";
import css from "./Autocomplete.module.css";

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
        className={classes(css.root, className)}
      >
        <AutocompleteInput
          aria-label={label}
          {...(placeholder === undefined ? {} : { placeholder })}
          className={classes(css.input)}
        />
        <AutocompleteTrigger aria-label={toggleLabel} className={classes(css.toggle)}>
          <IconChevronDownOutlineRegular />
        </AutocompleteTrigger>
      </div>
      <AutocompleteContent
        data-role="autocomplete-content"
        className={classes(surfaceCss.surface, css.content)}
      >
        <div aria-hidden="true" className={surfaceCss.material} />
        <AutocompleteList className={classes(css.list)}>
          {suggestions.map((suggestion) => (
            <AutocompleteItem
              key={suggestion}
              value={suggestion}
              label={suggestion}
              data-role="autocomplete-item"
              className={classes(css.item)}
            >
              <AutocompleteItemText className={classes(css.itemLabel)}>
                {suggestion}
              </AutocompleteItemText>
            </AutocompleteItem>
          ))}
        </AutocompleteList>
        <AutocompleteEmpty className={classes(css.empty)}>{emptyLabel}</AutocompleteEmpty>
      </AutocompleteContent>
    </UiAutocomplete>
  );
}
