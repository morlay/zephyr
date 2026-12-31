// 滑块：在一条轨道上拖一个滑块取值（`value` 由调用方持有；本包只封单值滑块）。
// 拖动、方向键 / PageUp / PageDown / Home / End、`aria-valuenow` / `aria-valuetext` 与那个参与表单的
// 隐藏原生 range 都由 `@ui-sdk/react/slider` 绑定（focus 落在原生 range 上，所以焦点环挂在轨道外壳）。
// 视觉自写（上游 `ui-primitives` 没有同名件）：4px 轨道（胶囊配 `corner-shape: round`、
// `--dsw-alias-bg-layer-3` 底）、主色指示条、16px 圆形滑块（layer-1 底 + `border-l4` 描边 + shadow-lv1）。

import type { ReactNode } from "react";
import {
  Slider as UiSlider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@ui-sdk/react/slider";
import { classes } from "../classes.ts";
import { sliderRecipe } from "./Slider.css.ts";

export interface SliderProps {
  /** 当前值；控件完全受控（单值）。 */
  value: number;
  /** 请求的下一个值。 */
  onChange: (next: number) => void;
  /** 滑块的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 下界；缺省 0。 */
  min?: number | undefined;
  /** 上界；缺省 100。 */
  max?: number | undefined;
  /** 步长；缺省 1。 */
  step?: number | undefined;
  /** 是否拒绝拖动。 */
  disabled?: boolean;
  /** 是否在右侧画当前值的文字。 */
  showValue?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个滑块。
 * @param props - 当前值、回调、范围、步长与无障碍名。
 * @returns 滑块（轨道 + 滑块 + 可选的数值）。
 */
export function Slider({
  value,
  onChange,
  label,
  min,
  max,
  step,
  disabled = false,
  showValue = false,
  className,
}: SliderProps): ReactNode {
  const styles = sliderRecipe();
  return (
    <UiSlider
      value={value}
      onValueChange={(next) => {
        if (typeof next === "number") onChange(next);
      }}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      {...(step === undefined ? {} : { step })}
      disabled={disabled}
      data-role="slider"
      className={(state) => classes(sliderRecipe({ disabled: state.disabled }).root, className)}
    >
      <SliderControl className={classes(styles.control)}>
        <SliderTrack className={classes(styles.track)}>
          <SliderIndicator className={classes(styles.indicator)} />
        </SliderTrack>
        <SliderThumb aria-label={label} className={classes(styles.thumb)} />
      </SliderControl>
      {showValue ? <SliderValue className={classes(styles.value)} /> : null}
    </UiSlider>
  );
}
