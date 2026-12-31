// 颜色选择：一块色域（两通道）+ 一条色相滑块 + 一个十六进制文本框。
// 指针拖动、方向键、色域 / 滑块的 `role=slider` 值、文本框解析（回车或失焦生效）与参与表单的隐藏
// input 都由 `@ui-sdk/react/color-picker` 绑定；`value` 是 CSS 颜色字符串，由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名件）：色域与滑块底由 ui-sdk 写的渐变变量
// （`--color-area-background` / `--color-slider-background`）铺，滑块圆点与文本框照上游
// `Input.module.css` 的 `.wrap` 与 `Switch.module.css` 的圆形滑块档。

import type { ReactNode } from "react";
import {
  ColorPicker as UiColorPicker,
  ColorPickerArea,
  ColorPickerAreaCanvas,
  ColorPickerAreaThumb,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
} from "@ui-sdk/react/color-picker";
import { classes } from "../classes.ts";
import { colorPickerRecipe, colorPickerRowStyle } from "./ColorPicker.css.ts";

export interface ColorPickerProps {
  /** 当前颜色（CSS 颜色字符串，如 `"hsl(210 80% 50%)"` 或 `"#3366ff"`）；控件完全受控。 */
  value: string;
  /** 请求的下一个颜色。 */
  onChange: (next: string) => void;
  /** 色域的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 色相滑块的无障碍名（本地化，由渲染点给）。 */
  hueLabel: string;
  /** 文本框的无障碍名（本地化，由渲染点给）。 */
  inputLabel: string;
  /** 是否拒绝调整。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个颜色选择器。
 * @param props - 当前颜色、回调与三处无障碍名。
 * @returns 色域、色相滑块与文本框。
 */
export function ColorPicker({
  value,
  onChange,
  label,
  hueLabel,
  inputLabel,
  disabled = false,
  className,
}: ColorPickerProps): ReactNode {
  return (
    <UiColorPicker
      value={value}
      onValueChange={(next: unknown) => {
        if (typeof next === "string") onChange(next);
      }}
      disabled={disabled}
      data-role="color-picker"
      className={(state) => classes(colorPickerRecipe(state).root, className)}
    >
      <div className={colorPickerRowStyle}>
        <ColorPickerArea className={(state) => classes(colorPickerRecipe(state).area)}>
          <ColorPickerAreaCanvas />
          <ColorPickerAreaThumb
            aria-label={label}
            data-role="color-picker-area-thumb"
            className={(state) => classes(colorPickerRecipe(state)["area-thumb"])}
          />
        </ColorPickerArea>
        <ColorPickerSlider
          channel="hue"
          orientation="vertical"
          className={(state) => classes(colorPickerRecipe(state).slider)}
        >
          <ColorPickerSliderThumb
            aria-label={hueLabel}
            data-role="color-picker-slider-thumb"
            className={(state) => classes(colorPickerRecipe(state)["slider-thumb"])}
          />
        </ColorPickerSlider>
      </div>
      <ColorPickerInput
        aria-label={inputLabel}
        data-role="color-picker-input"
        className={(state) => classes(colorPickerRecipe(state).input)}
      />
    </UiColorPicker>
  );
}
