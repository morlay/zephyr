// 加载指示：视觉是 `Spinner.css.ts` —— 重写自上游 `ui-primitives` 的 `StateDot.module.css` 的 `ongoing` 档
// （14px 环 + 双半环呼吸 + 整体旋转；DOM 照上游 `StateDot.tsx` 的 `OngoingLoader`，框架层不能引上游 tsx）。
// 与上游差两处：不接 `size`（固定 14px）；不做动画相位同步（上游的 `--dsh-state-dot-phase` 要让多个 loader 同相，
// 这里各转各的）。

import type { ReactNode } from "react";
import {
  spinnerArcStyle,
  spinnerClipStyle,
  spinnerRotorStyle,
  spinnerStyle,
  spinnerTrackStyle,
} from "./Spinner.css.ts";

export interface SpinnerProps {
  // 无障碍名（转圈本身没有文字）。
  label: string;
}

export function Spinner({ label }: SpinnerProps): ReactNode {
  return (
    <span className={spinnerStyle} role="status" aria-label={label} data-state="ongoing">
      <span className={spinnerTrackStyle} />
      <span className={spinnerRotorStyle}>
        <span className={spinnerClipStyle} data-side="left">
          <span className={spinnerArcStyle} />
        </span>
        <span className={spinnerClipStyle} data-side="right">
          <span className={spinnerArcStyle} />
        </span>
      </span>
    </span>
  );
}
