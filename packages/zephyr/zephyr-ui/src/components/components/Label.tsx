// 标签：一段给控件命名的文字（`<label>`，靠 `htmlFor` 指向控件或直接包裹它）。
// 点击激活控件、把标签登记进控件的可访问名由 `@ui-sdk/react/label` 给；视觉自写（dsh 没有独立的 label 件，
// 字号档写在各表单表里）：主字色 + 13px / 20px / 500（照上游 `ConfigField.module.css` 的 `.head label`）。

import type { ComponentProps, ReactNode } from "react";
import { Label as UiLabel } from "@ui-sdk/react/label";
import { classes } from "../classes.ts";
import css from "./Label.module.css";

/** label 的对外 props：原生 `label` 那套（`htmlFor` / `id` / `children` …）。 */
export interface LabelProps extends Omit<ComponentProps<typeof UiLabel>, "className"> {
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个标签。
 * @param props - 标签文字与它要点名的控件（`htmlFor`，或包裹控件）。
 * @returns 标签元素。
 */
export function Label({ className, ...rest }: LabelProps): ReactNode {
  return <UiLabel data-role="label" className={classes(css.label, className)} {...rest} />;
}
