// 表单字段组：`fieldset` + `legend` 的语义，加上本包的复位与间距（浏览器给 fieldset 的那圈边框与内距
// 在这里复位；业务不写样式也不裸用 fieldset）。组里的选项组 / 输入框照常由调用方摆。
// 视觉在 `Fieldset.css.ts`（两个静态常量：外框 12px 缝、题头 4px 缝）。

import type { HTMLAttributes, ReactNode } from "react";
import { classes } from "../classes.ts";
import { fieldsetLegendStyle, fieldsetStyle } from "./Fieldset.css.ts";

export interface FieldsetProps extends Omit<
  HTMLAttributes<HTMLFieldSetElement>,
  "children" | "className"
> {
  /** 组名（`legend`）：题目文本或字段标题。 */
  legend?: ReactNode;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  children?: ReactNode;
}

/**
 * 画一个字段组。
 * @param props - 组名、摆放类与组内容。
 * @returns 字段组元素。
 */
export function Fieldset({ legend, className, children, ...rest }: FieldsetProps): ReactNode {
  return (
    <fieldset {...rest} data-role="fieldset" className={classes(fieldsetStyle, className)}>
      {legend == null ? null : <legend className={fieldsetLegendStyle}>{legend}</legend>}
      {children}
    </fieldset>
  );
}
