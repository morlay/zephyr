// 时间输入：时 / 分（可选秒）分段输入，方向键与数字键入按段走位，整值随表单提交。
// 分段、走位、范围（`min` / `max`）与 12 / 24 小时制都由 `@ui-sdk/react/time-input` 绑定；`value` 是
// `"14:30"` 这样的字符串（`null` 表示空），由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名片）：外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px 描边、
// radius-md、layer-1 底），分段用 `--dsw-alias-label-primary`、段间文字用三级字色。

import type { ReactNode } from "react";
import {
  TimeInput as UiTimeInput,
  TimeInputSegment,
  type HourCycle,
  type TimeInputGranularity,
} from "@ui-sdk/react/time-input";
import { classes } from "../classes.ts";
import { timeInputLiteralStyle, timeInputSegmentStyle, timeInputStyle } from "./TimeInput.css.ts";

export interface TimeInputProps {
  /** 当前时间（`"14:30"` 或 `"14:30:15"`），`null` 表示空。控件完全受控。 */
  value: string | null;
  /** 请求的下一个时间（每段都填满时给值，清空一段时给 `null`）。 */
  onChange: (next: string | null) => void;
  /** 这一组分段的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 最小单位（时 / 分 / 秒）；缺省 `minute`。 */
  granularity?: TimeInputGranularity | undefined;
  /** 12 或 24 小时制；缺省按 locale。 */
  hourCycle?: HourCycle | undefined;
  /** 最早的时间（`"09:00"`）。 */
  min?: string | undefined;
  /** 最晚的时间（`"17:30"`）。 */
  max?: string | undefined;
  /** 决定分隔符与计时习惯的语言；缺省按页面。 */
  locale?: string | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 只读（看得到、选得了，改不了）。 */
  readOnly?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个时间输入。
 * @param props - 当前时间、回调、粒度 / 制式 / 范围与无障碍名。
 * @returns 时间输入（分段行）。
 */
export function TimeInput({
  value,
  onChange,
  label,
  granularity,
  hourCycle,
  min,
  max,
  locale,
  disabled = false,
  readOnly = false,
  className,
}: TimeInputProps): ReactNode {
  return (
    <UiTimeInput
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      {...(granularity === undefined ? {} : { granularity })}
      {...(hourCycle === undefined ? {} : { hourCycle })}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      {...(locale === undefined ? {} : { locale })}
      disabled={disabled}
      readOnly={readOnly}
      aria-label={label}
      data-role="time-input"
      className={classes(timeInputStyle, className)}
    >
      {(state) =>
        state.segments.map((segment) => (
          <TimeInputSegment
            key={segment.key}
            segment={segment}
            className={segment.editable ? timeInputSegmentStyle : timeInputLiteralStyle}
            {...(segment.editable ? { "data-role": "time-input-segment" } : {})}
          />
        ))
      }
    </UiTimeInput>
  );
}
