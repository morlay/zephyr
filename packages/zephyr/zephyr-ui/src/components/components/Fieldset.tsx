// 表单字段组：`fieldset` + `legend` 的语义，加上本包的复位与间距（浏览器给 fieldset 的那圈边框与内距
// 在这里复位；业务不写样式也不裸用 fieldset）。组里的选项组 / 输入框照常由调用方摆。

import type { HTMLAttributes, ReactNode } from "react";
import { classes } from "../classes.ts";
import css from "./Fieldset.module.css";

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
    <fieldset {...rest} data-role="fieldset" className={classes(css.fieldset, className)}>
      {legend == null ? null : <legend className={css.legend}>{legend}</legend>}
      {children}
    </fieldset>
  );
}
