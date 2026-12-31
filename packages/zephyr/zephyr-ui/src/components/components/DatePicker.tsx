// 日期选择：一个文本框 + 一个日历年历的浮层（点日期或直接打字都行）。
// 打字解析、开关浮层、月历翻页与选中都由 `@ui-sdk/react/date-picker` 绑定；`value`（`"2026-03-14"`）由调用方持有。
// 视觉在 `DatePicker.css.ts`（slotsRecipe 的 `disabled` / `invalid` 变体吃 part state）+ `surface.css.ts` 的浮层材质。

import type { ReactNode } from "react";
import {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekdays,
  CalendarWeeks,
  DatePicker as UiDatePicker,
  DatePickerContent,
  DatePickerInput,
  DatePickerTrigger,
} from "@ui-sdk/react/date-picker";
import { classes } from "../classes.ts";
import { ChevronLeft, ChevronRight } from "../icons/icons.tsx";
import {
  datePickerDayStyle,
  datePickerFieldStyle,
  datePickerGridStyle,
  datePickerHeadStyle,
  datePickerHeadingStyle,
  datePickerRecipe,
  datePickerStepStyle,
  datePickerWeekdaysStyle,
} from "./DatePicker.css.ts";
import { surfaceMaterialStyle, surfaceRecipe } from "./surface.css.ts";

export interface DatePickerProps {
  /** 选中的日期（`"2026-03-14"`），`null` 表示空。控件完全受控。 */
  value: string | null;
  /** 请求的下一个日期（点一天、打字回车或清空）。 */
  onChange: (next: string | null) => void;
  /** 文本框的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 日历按钮的无障碍名（本地化，由渲染点给）。 */
  triggerLabel: string;
  /** 上一月 / 下一月按钮的无障碍名（本地化，由渲染点给）。 */
  previousLabel: string;
  nextLabel: string;
  /** 文本框为空时的提示。 */
  placeholder?: string | undefined;
  /** 最早可选的日期。 */
  min?: string | undefined;
  /** 最晚可选的日期。 */
  max?: string | undefined;
  /** 决定日期顺序与月名的语言；缺省按页面。 */
  locale?: string | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个日期选择器（文本框 + 浮层日历）。
 * @param props - 当前日期、回调、范围与无障碍名。
 * @returns 文本框、日历按钮与（打开时的）浮层日历。
 */
export function DatePicker({
  value,
  onChange,
  label,
  triggerLabel,
  previousLabel,
  nextLabel,
  placeholder,
  min,
  max,
  locale,
  disabled = false,
  className,
}: DatePickerProps): ReactNode {
  const root = classes(datePickerRecipe({ disabled }).root, className);
  return (
    <UiDatePicker
      mode="single"
      value={value}
      onValueChange={(next: unknown) => {
        onChange(typeof next === "string" ? next : null);
      }}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      {...(locale === undefined ? {} : { locale })}
      disabled={disabled}
      data-role="date-picker"
      className={root}
    >
      <div className={datePickerFieldStyle}>
        <DatePickerInput
          aria-label={label}
          {...(placeholder === undefined ? {} : { placeholder })}
          data-role="date-picker-input"
          className={(state) =>
            datePickerRecipe({ disabled: state.disabled, invalid: state.invalid }).input
          }
        />
        <DatePickerTrigger
          aria-label={triggerLabel}
          data-role="date-picker-trigger"
          className={(state) => datePickerRecipe({ disabled: state.disabled }).trigger}
        />
      </div>
      <DatePickerContent
        data-role="date-picker-content"
        className={classes(surfaceRecipe(), datePickerRecipe().content)}
      >
        <div aria-hidden="true" className={surfaceMaterialStyle} />
        <div className={datePickerHeadStyle}>
          <CalendarPrevious
            aria-label={previousLabel}
            data-role="calendar-previous"
            className={datePickerStepStyle}
          >
            <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />
          </CalendarPrevious>
          <CalendarHeading className={datePickerHeadingStyle} />
          <CalendarNext
            aria-label={nextLabel}
            data-role="calendar-next"
            className={datePickerStepStyle}
          >
            <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </CalendarNext>
        </div>
        <CalendarGrid className={datePickerGridStyle}>
          <CalendarWeekdays className={datePickerWeekdaysStyle} />
          <CalendarWeeks>
            {(cell) => (
              <CalendarDay
                value={cell.date}
                data-role="calendar-day"
                data-date={cell.date}
                className={datePickerDayStyle}
              />
            )}
          </CalendarWeeks>
        </CalendarGrid>
      </DatePickerContent>
    </UiDatePicker>
  );
}
