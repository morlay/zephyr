// 日期选择：一个文本框 + 一个日历年历的浮层（点日期或直接打字都行）。
// 打字解析、开关浮层、月历翻页与选中都由 `@ui-sdk/react/date-picker` 绑定；`value`（`"2026-03-14"`）由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名件）：文本框外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、
// 0.5px 描边、radius-md、layer-1 底），浮层材质复用上游 `MenuSurface.module.css` 的 `.surface` / `.material`
// （与 Menu / Select 同一做法），网格与格子与同批 `Calendar.module.css` 同一档。定位归 ui-sdk
// （popover + 内联坐标），本包只把 `.surface` 的 relative 复位成 fixed。

import type { ReactNode } from "react";
import surfaceCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/MenuSurface.module.css";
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
import { IconChevronLeftOutlineRegular, IconChevronRightOutlineRegular } from "../icons/icons.tsx";
import css from "./DatePicker.module.css";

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
      className={classes(css.root, className)}
    >
      <div className={classes(css.field)}>
        <DatePickerInput
          aria-label={label}
          {...(placeholder === undefined ? {} : { placeholder })}
          data-role="date-picker-input"
          className={classes(css.input)}
        />
        <DatePickerTrigger
          aria-label={triggerLabel}
          data-role="date-picker-trigger"
          className={classes(css.trigger)}
        />
      </div>
      <DatePickerContent
        data-role="date-picker-content"
        className={classes(surfaceCss.surface, css.content)}
      >
        <div aria-hidden="true" className={surfaceCss.material} />
        <div className={classes(css.head)}>
          <CalendarPrevious
            aria-label={previousLabel}
            data-role="calendar-previous"
            className={classes(css.step)}
          >
            <IconChevronLeftOutlineRegular />
          </CalendarPrevious>
          <CalendarHeading className={classes(css.heading)} />
          <CalendarNext
            aria-label={nextLabel}
            data-role="calendar-next"
            className={classes(css.step)}
          >
            <IconChevronRightOutlineRegular />
          </CalendarNext>
        </div>
        <CalendarGrid className={classes(css.grid)}>
          <CalendarWeekdays className={classes(css.weekdays)} />
          <CalendarWeeks>
            {(cell) => (
              <CalendarDay
                value={cell.date}
                data-role="calendar-day"
                data-date={cell.date}
                className={classes(css.day)}
              />
            )}
          </CalendarWeeks>
        </CalendarGrid>
      </DatePickerContent>
    </UiDatePicker>
  );
}
