// 加载指示：视觉吃上游 `ui-primitives` 的 `StateDot.module.css` 的 `ongoing` 档（14px 环 + 双半环呼吸），
// DOM 照上游 `StateDot.tsx` 的 `OngoingLoader`（框架层不能引上游 tsx，结构照抄）；本包只在 `Spinner.module.css`
// 里给缺省的 14px 尺寸与它按 24 单位算的两个变量。
// 与上游差两处：不接 `size`（固定 `ongoing` 缺省 14px）；不做动画相位同步（上游的 `--dsh-state-dot-phase`
// 要让多个 loader 同相，这里各转各的）。
//
// 上游选择器 → ui-sdk 落点见 `style-map.ts`（`StateDot.module.css` 那条：`spinner` / `spinnerTrack` /
// `spinnerRotor` / `spinnerClip[data-side]` / `spinnerArc` 逐个挂上，`data-side` 照上游落）。

import type { ReactNode } from "react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/StateDot.module.css";
import { classes } from "../classes.ts";
import css from "./Spinner.module.css";

export interface SpinnerProps {
  // 无障碍名（转圈本身没有文字）。
  label: string;
}

export function Spinner({ label }: SpinnerProps): ReactNode {
  return (
    <span
      className={classes(uiCss.spinner, css.spinner)}
      role="status"
      aria-label={label}
      data-state="ongoing"
    >
      <span className={uiCss.spinnerTrack} />
      <span className={uiCss.spinnerRotor}>
        <span className={uiCss.spinnerClip} data-side="left">
          <span className={uiCss.spinnerArc} />
        </span>
        <span className={uiCss.spinnerClip} data-side="right">
          <span className={uiCss.spinnerArc} />
        </span>
      </span>
    </span>
  );
}
