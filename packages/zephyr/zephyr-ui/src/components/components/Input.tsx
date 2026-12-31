// 单行输入框（搜索框、行内表单）。多行编辑用 `MultilineField`。
// 渲染用 `@ui-sdk/react/input` 的 `InputGroup` + `Input`；调用方拿到的仍是原生 input 的那套 props
// （`value` / `onChange` / `type` / `placeholder` …），所以调用点不用改写法。
// 视觉是 `Input.css.ts` 的三个静态常量（wrap / icon / input）—— 重写自上游 `ui-primitives` 的
// `Input.module.css`（不再 import 上游表）；外壳的 `data-slot="input-group"` 照 ui-sdk 落（`Field.css.ts` 的 `:has` 靠它）。

import { forwardRef, type ComponentProps, type ReactNode } from "react";
import { Input as UiInput, InputGroup } from "@ui-sdk/react/input";
import { classes } from "../classes.ts";
import { inputIconStyle, inputStyle, inputWrapBareStyle, inputWrapStyle } from "./Input.css.ts";

/** input 的对外 props：原生 input 那套（`value` / `onChange` / `type` / `placeholder` …）+ 可选前置图标。 */
export interface InputProps extends Omit<ComponentProps<typeof UiInput>, "className"> {
  /** 前置 16px 图标（搜索框那个放大镜）。 */
  icon?: ReactNode;
  /** 裸档：不画外壳（无描边 / 底色 / 内距）——给自己画框的容器用（`SearchBar` 的框），且吃掉剩下的宽。 */
  bare?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个单行输入框（可带前置图标）。
 * @param props - 原生 input 属性 + 可选图标。
 * @param ref - 落到原生 input 上。
 * @returns 包着图标与 input 的外壳。
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { icon, bare = false, className, ...rest },
  ref,
): ReactNode {
  return (
    <InputGroup
      className={classes(bare ? inputWrapBareStyle : inputWrapStyle, className)}
      data-role="input"
    >
      {icon != null && <span className={inputIconStyle}>{icon}</span>}
      <UiInput ref={ref} className={inputStyle} {...rest} />
    </InputGroup>
  );
});
