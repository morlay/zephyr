// 多行文本：官方通用表单只有单行控件，这个按官方输入框的数值画（边框 / 圆角 / 字号 / 内距），
// 输入行为由 `@ui-sdk/react/textarea` 自动绑定（Field 上下文、受控 / 非受控、自适应高度），
// 视觉在 `MultilineField.css.ts`（静态常量 + 原生 `:disabled` / `:focus-visible` 选择器）。

import type { ComponentProps } from "react";
import { Textarea } from "@ui-sdk/react/textarea";
import { classes } from "../classes.ts";
import { multilineFieldStyle } from "./MultilineField.css.ts";

export type MultilineFieldProps = Omit<ComponentProps<typeof Textarea>, "className"> & {
  className?: string;
};

export function MultilineField({ rows = 3, className, ...rest }: MultilineFieldProps) {
  return (
    <Textarea
      rows={rows}
      data-role="multiline-field"
      className={classes(multilineFieldStyle, className)}
      {...rest}
    />
  );
}
