// 选项组：单选 / 多选的选项行（左边序号方块或勾选框、选项名、可选的「推荐」徽标与灰色描述），
// 末尾可带一行「输入你的答案」的自定义答案行。版式照上游 `ui-user-questions` 的 `QuestionComposer`（同一套
// 序号方块 / 40px 行高 / 选中浅底描边 / 自定义行），行为与可访问性走原生 `button` + `role=radio|checkbox` +
// `aria-checked`（键盘与焦点由浏览器给）。选中由调用方持有（`value` 是选中项的值列表）。
// 视觉在 `ChoiceGroup.css.ts`（纯 `style()` 常量 + 属性选择器）。

import type { ReactNode } from "react";
import { recommendedLabelOf } from "../behavior/recommended-label.ts";
import { classes } from "../classes.ts";
import { Check, Pencil } from "../icons/icons.tsx";
import {
  choiceGroupBadgeStyle,
  choiceGroupCheckboxCheckedStyle,
  choiceGroupCheckboxStyle,
  choiceGroupChoiceStyle,
  choiceGroupCopyStyle,
  choiceGroupCustomRowStyle,
  choiceGroupDescriptionStyle,
  choiceGroupFieldStyle,
  choiceGroupLabelStyle,
  choiceGroupLineStyle,
  choiceGroupNumberStyle,
  choiceGroupStyle,
} from "./ChoiceGroup.css.ts";

/** 一个选项。 */
export interface ChoiceOption {
  /** 提交出去的值（也是 `value` 里的那一项）。 */
  value: string;
  /** 选项名（本地化；带 `(推荐)` 后缀时显示会去掉后缀并给徽标）。 */
  label: string;
  /** 选项的补充说明（可省；灰色小字）。 */
  description?: string | undefined;
}

/** 选项组末尾的自定义答案行（「输入你的答案」）。 */
export interface ChoiceCustom {
  /** 当前草稿文本。 */
  value: string;
  /** 空行提示（本地化）。 */
  placeholder: string;
  /** 这一行的无障碍名（本地化）。 */
  label: string;
  /** 草稿变了。 */
  onChange: (value: string) => void;
}

export interface ChoiceGroupProps {
  /** 按显示顺序排的选项。 */
  options: readonly ChoiceOption[];
  /** 选中的值（单选 0/1 项，多选任意项）。 */
  value: readonly string[];
  /** 选中的值变了（单选换值、多选增删）。 */
  onChange: (next: readonly string[]) => void;
  /** 多选（勾选框）还是单选（序号方块）；缺省单选。 */
  multiple?: boolean;
  /** 锁住每一项。 */
  disabled?: boolean;
  /** 「推荐」徽标的文案（本地化）；不给就不画徽标（选项名照旧去后缀）。 */
  recommendedLabel?: string | undefined;
  /** 可省的自定义答案行（放在选项之后）。 */
  custom?: ChoiceCustom | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一组选项（可带一行自定义答案）。
 * @param props - 选项、当前选中、回调与可选的推荐文案 / 自定义行。
 * @returns 选项组元素。
 */
export function ChoiceGroup({
  options,
  value,
  onChange,
  multiple = false,
  disabled = false,
  recommendedLabel,
  custom,
  className,
}: ChoiceGroupProps): ReactNode {
  const toggle = (choice: string): void => {
    if (multiple) {
      onChange(
        value.includes(choice) ? value.filter((item) => item !== choice) : [...value, choice],
      );
      return;
    }
    onChange(value.includes(choice) ? [] : [choice]);
  };
  return (
    <div
      data-role="choice-group"
      data-multiple={multiple ? "true" : "false"}
      role={multiple ? "group" : "radiogroup"}
      className={classes(choiceGroupStyle, className)}
    >
      {options.map((option, index) => {
        const display = recommendedLabelOf(option.label);
        const selected = value.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            data-role="choice"
            data-value={option.value}
            data-selected={selected ? "true" : "false"}
            role={multiple ? "checkbox" : "radio"}
            aria-checked={selected}
            aria-label={display.label}
            disabled={disabled}
            className={choiceGroupChoiceStyle}
            onClick={() => {
              toggle(option.value);
            }}
          >
            {multiple ? (
              <span
                className={classes(
                  choiceGroupCheckboxStyle,
                  selected ? choiceGroupCheckboxCheckedStyle : undefined,
                )}
                aria-hidden="true"
              >
                {selected ? <Check size={12} strokeWidth={1.5} aria-hidden="true" /> : null}
              </span>
            ) : (
              <span className={choiceGroupNumberStyle} aria-hidden="true">
                {String(index + 1)}
              </span>
            )}
            <span className={choiceGroupCopyStyle}>
              <span className={choiceGroupLineStyle}>
                <span className={choiceGroupLabelStyle}>{display.label}</span>
                {display.recommended && recommendedLabel !== undefined ? (
                  <span data-role="choice-recommended" className={choiceGroupBadgeStyle}>
                    {recommendedLabel}
                  </span>
                ) : null}
              </span>
              {option.description === undefined || option.description.trim() === "" ? null : (
                <span className={choiceGroupDescriptionStyle}>{option.description}</span>
              )}
            </span>
          </button>
        );
      })}
      {custom === undefined ? null : (
        <div data-role="choice-custom" className={choiceGroupCustomRowStyle}>
          {multiple ? (
            <span
              className={classes(
                choiceGroupCheckboxStyle,
                custom.value !== "" ? choiceGroupCheckboxCheckedStyle : undefined,
              )}
              aria-hidden="true"
            >
              {custom.value === "" ? null : (
                <Check size={12} strokeWidth={1.5} aria-hidden="true" />
              )}
            </span>
          ) : (
            <span className={choiceGroupNumberStyle} aria-hidden="true">
              <Pencil size={12} strokeWidth={1.5} aria-hidden="true" />
            </span>
          )}
          <textarea
            className={choiceGroupFieldStyle}
            aria-label={custom.label}
            placeholder={custom.placeholder}
            rows={1}
            value={custom.value}
            disabled={disabled}
            onChange={(event) => {
              custom.onChange(event.currentTarget.value);
            }}
          />
        </div>
      )}
    </div>
  );
}
