// 量值条：一个已知范围内的读数（磁盘占用、配额、评分这类），不是「还剩多少任务」。
// 量值语义（`role=meter`、`aria-valuenow` / `aria-valuetext`）与指示条宽度都由
// `@ui-sdk/react/meter` 绑定；`value` 由调用方持有（读数，用户改不了它）。
// 视觉自写（上游 `ui-primitives` 没有同名件，落在 `Meter.css.ts` 的 slotsRecipe）：与同批 `Progress` 同一档 ——
// 4px 轨道（胶囊配 `corner-shape: round`）、主色指示条、标题 13/20/500 + 数值 13/20 三级字色等宽数字。

import type { ReactNode } from "react";
import {
  Meter as UiMeter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "@ui-sdk/react/meter";
import { classes } from "../classes.ts";
import { meterHeadStyle, meterRecipe } from "./Meter.css.ts";

export interface MeterProps {
  /** 读数（`min`–`max`，缺省 0–100）；控件完全受控。 */
  value: number;
  /** 下界；缺省 0。 */
  min?: number;
  /** 上界；缺省 100。 */
  max?: number;
  /** 量值条的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 是否在标题右侧画百分比数值。 */
  showValue?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一条量值条。
 * @param props - 读数、范围、无障碍名与是否显示数值。
 * @returns 量值条（标题行 + 轨道）。
 */
export function Meter({
  value,
  min,
  max,
  label,
  showValue = false,
  className,
}: MeterProps): ReactNode {
  const styles = meterRecipe();
  return (
    <UiMeter
      value={value}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      data-role="meter"
      className={classes(styles.root, className)}
    >
      <div className={meterHeadStyle}>
        <MeterLabel className={classes(styles.label)}>{label}</MeterLabel>
        {showValue ? <MeterValue className={classes(styles.value)} /> : null}
      </div>
      <MeterTrack className={classes(styles.track)}>
        <MeterIndicator className={classes(styles.indicator)} />
      </MeterTrack>
    </UiMeter>
  );
}
