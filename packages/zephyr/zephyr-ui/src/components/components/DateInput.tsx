// 日期输入：年 / 月 / 日分段输入，方向键与数字键入按段走位，整值随表单提交。
// 分段、走位、范围（`min` / `max`）与本地化的段顺序都由 `@ui-sdk/react/date-input` 绑定；`value` 是
// `"2026-03-14"` 这样的字符串（`null` 表示空），由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名片）：与同包 `TimeInput.module.css` 同一档（外壳照上游
// `Input.module.css` 的 `.wrap`，分段等宽数字居中、段间文字三级字色、聚焦时外壳描边换 `border.accent`（聚焦蓝，不是主色））。

import type { ReactNode } from "react";
import { DateInput as UiDateInput, DateInputSegment } from "@ui-sdk/react/date-input";
import { classes } from "../classes.ts";
import { dateInputLiteralStyle, dateInputSegmentStyle, dateInputStyle } from "./DateInput.css.ts";

export interface DateInputProps {
  /** 当前日期（`"2026-03-14"`），`null` 表示空。控件完全受控。 */
  value: string | null;
  /** 请求的下一个日期（每段都填满时给值，清空一段时给 `null`）。 */
  onChange: (next: string | null) => void;
  /** 这一组分段的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 最早可填的日期（`"2026-01-01"`）。 */
  min?: string | undefined;
  /** 最晚可填的日期（`"2026-12-31"`）。 */
  max?: string | undefined;
  /** 决定段顺序与分隔符的语言；缺省按页面。 */
  locale?: string | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 只读（看得到、选得了，改不了）。 */
  readOnly?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个日期输入。
 * @param props - 当前日期、回调、范围与无障碍名。
 * @returns 日期输入（分段行）。
 */
export function DateInput({
  value,
  onChange,
  label,
  min,
  max,
  locale,
  disabled = false,
  readOnly = false,
  className,
}: DateInputProps): ReactNode {
  return (
    <UiDateInput
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      {...(locale === undefined ? {} : { locale })}
      disabled={disabled}
      readOnly={readOnly}
      aria-label={label}
      data-role="date-input"
      className={classes(dateInputStyle, className)}
    >
      {(state) =>
        state.segments.map((segment) => (
          <DateInputSegment
            key={segment.key}
            segment={segment}
            className={segment.editable ? dateInputSegmentStyle : dateInputLiteralStyle}
            {...(segment.editable ? { "data-role": "date-input-segment" } : {})}
          />
        ))
      }
    </UiDateInput>
  );
}
