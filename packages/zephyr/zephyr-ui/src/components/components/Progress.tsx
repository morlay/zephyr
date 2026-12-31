// 进度条：一项任务的完成量（`value` 为 `null` 时是不定态 —— 还在跑但不知道还剩多少）。
// 进度语义（`role=progressbar`、`aria-valuenow` / `aria-valuetext`、`data-indeterminate` /
// `data-progressing` / `data-complete`）与指示条的宽度都由 `@ui-sdk/react/progress` 绑定。
// 视觉自写（上游 `ui-primitives` 没有同名件）：4px 轨道（胶囊配 `corner-shape: round`）、主色指示条、
// 标题 13/20/500 + 数值 13/20 三级字色等宽数字；不定态用一段来回扫的指示条（`prefers-reduced-motion`
// 下停住）。数值文字是给眼睛看的，读屏念的是 root 的 `aria-valuetext`（ui-sdk 已把可见数值 `aria-hidden`）。

import type { ReactNode } from "react";
import {
  Progress as UiProgress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@ui-sdk/react/progress";
import { classes } from "../classes.ts";
import { progressHeadStyle, progressRecipe } from "./Progress.css.ts";

export interface ProgressProps {
  /** 完成量（`min`–`max`，缺省 0–100）；`null` 表示不定态。控件完全受控。 */
  value: number | null;
  /** 进度条的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 是否在标题右侧画百分比数值。 */
  showValue?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一条进度条。
 * @param props - 完成量、无障碍名与是否显示数值。
 * @returns 进度条（标题行 + 轨道）。
 */
export function Progress({ value, label, showValue = false, className }: ProgressProps): ReactNode {
  const styles = progressRecipe();
  return (
    <UiProgress value={value} data-role="progress" className={classes(styles.root, className)}>
      <div className={progressHeadStyle}>
        <ProgressLabel className={classes(styles.label)}>{label}</ProgressLabel>
        {showValue ? <ProgressValue className={classes(styles.value)} /> : null}
      </div>
      <ProgressTrack className={classes(styles.track)}>
        {/* 不定态是 ui-sdk `progress` 的 part state 字段 `status`：指示条换来回扫的扫光。 */}
        <ProgressIndicator
          className={(state) => classes(progressRecipe({ status: state.status }).indicator)}
        />
      </ProgressTrack>
    </UiProgress>
  );
}
