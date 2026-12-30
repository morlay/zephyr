// 单行输入框（搜索框、行内表单）。多行编辑用 `MultilineField`。
// 渲染用 `@ui-sdk/react/input` 的 `InputGroup` + `Input`；调用方拿到的仍是原生 input 的那套 props
// （`value` / `onChange` / `type` / `placeholder` …），所以调用点不用改写法。
// 视觉直接吃上游 `ui-primitives` 的 `Input.module.css`（没有差异表：本包不加载 `@ui-sdk/core/web.css`
// 与 `layer.css`，原先那两条「复位 ui-sdk 默认层」的规则是空转，已删；焦点色与 placeholder 都在上游表里）。
// 映射见 `style-map.ts`（`Input.module.css` 那条）。

import { forwardRef, type ComponentProps, type ReactNode } from "react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/Input.module.css";
import { Input as UiInput, InputGroup } from "@ui-sdk/react/input";
import { classes } from "../classes.ts";

/** input 的对外 props：原生 input 那套（`value` / `onChange` / `type` / `placeholder` …）+ 可选前置图标。 */
export interface InputProps extends Omit<ComponentProps<typeof UiInput>, "className"> {
  /** 前置 16px 图标（搜索框那个放大镜）。 */
  icon?: ReactNode;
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
  { icon, className, ...rest },
  ref,
): ReactNode {
  return (
    <InputGroup className={classes(uiCss.wrap, className)} data-role="input">
      {icon != null && <span className={uiCss.icon}>{icon}</span>}
      <UiInput ref={ref} className={classes(uiCss.input)} {...rest} />
    </InputGroup>
  );
});
