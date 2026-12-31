// 日历：一个月（或多月）的日期网格，点一天选中、方向键走位、PageUp / PageDown 翻月。
// 日期网格语义（`role=grid`、`role=gridcell`、每格的 `aria-label` / `aria-selected` / `aria-current` /
// `data-today` / `data-outside` / `data-disabled` / `data-unavailable`）、走位与翻页都由
// `@ui-sdk/react/calendar` 绑定；`value`（`"2026-03-14"`）由调用方持有。
// 视觉在 `Calendar.css.ts`：`calendarRecipe`（slotsRecipe）的变体吃 ui-sdk `calendar` 的 `CalendarDayState`。

import type { ReactNode } from "react";
import {
  Calendar as UiCalendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekdays,
  CalendarWeeks,
} from "@ui-sdk/react/calendar";
import { classes } from "../classes.ts";
import { ChevronLeft, ChevronRight } from "../icons/icons.tsx";
import {
  calendarHeadStyle,
  calendarRecipe,
  calendarStepStyle,
  calendarWeekdaysStyle,
} from "./Calendar.css.ts";

export interface CalendarProps {
  /** 选中的日期（`"2026-03-14"`），`null` 表示没选。控件完全受控。 */
  value: string | null;
  /** 请求的选中日期（点一天给日期，取消选中给 `null`）。 */
  onChange: (next: string | null) => void;
  /** 这一格日历的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 上一月按钮的无障碍名（本地化，由渲染点给）。 */
  previousLabel: string;
  /** 下一月按钮的无障碍名（本地化，由渲染点给）。 */
  nextLabel: string;
  /** 最早可选的日期（`"2026-01-01"`）。 */
  min?: string | undefined;
  /** 最晚可选的日期（`"2026-12-31"`）。 */
  max?: string | undefined;
  /** 决定月名与星期名的语言；缺省按页面。 */
  locale?: string | undefined;
  /** 是否整格禁用（看得到，选不了）。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个日历。
 * @param props - 选中日期、回调、范围与无障碍名。
 * @returns 日历（头行 + 日期网格）。
 */
export function Calendar({
  value,
  onChange,
  label,
  previousLabel,
  nextLabel,
  min,
  max,
  locale,
  disabled = false,
  className,
}: CalendarProps): ReactNode {
  return (
    <UiCalendar
      mode="single"
      value={value}
      onValueChange={(next: unknown) => {
        onChange(typeof next === "string" ? next : null);
      }}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      {...(locale === undefined ? {} : { locale })}
      disabled={disabled}
      aria-label={label}
      data-role="calendar"
      className={classes(calendarRecipe().root, className)}
    >
      <div className={calendarHeadStyle}>
        <CalendarPrevious
          aria-label={previousLabel}
          data-role="calendar-previous"
          className={calendarStepStyle}
        >
          <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />
        </CalendarPrevious>
        <CalendarHeading className={calendarRecipe().heading} />
        <CalendarNext
          aria-label={nextLabel}
          data-role="calendar-next"
          className={calendarStepStyle}
        >
          <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
        </CalendarNext>
      </div>
      <CalendarGrid className={calendarRecipe().grid}>
        <CalendarWeekdays className={calendarWeekdaysStyle} />
        <CalendarWeeks>
          {(cell) => (
            <CalendarDay
              value={cell.date}
              data-role="calendar-day"
              data-date={cell.date}
              className={(state) =>
                calendarRecipe({
                  today: state.today,
                  selected: state.selected,
                  outside: state.outside,
                  disabled: state.disabled,
                  unavailable: state.unavailable,
                }).day
              }
            />
          )}
        </CalendarWeeks>
      </CalendarGrid>
    </UiCalendar>
  );
}
