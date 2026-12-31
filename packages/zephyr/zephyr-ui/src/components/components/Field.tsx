// 字段：标签 + 控件 + 可选描述 + 可选错误文案的一列。
// 关联由 `@ui-sdk/react/field` 绑定：标签的 `for` 与控件的 `aria-describedby` / `aria-invalid` / `disabled`
// 由它写；字段里的控件（本包的 `Input` / `MultilineField` / `NumberInput` / `PasswordInput`）会自己加入
// Field 上下文，所以调用方不用手写 id 与 aria-*。
// 视觉是 `Field.css.ts` 的 slotsRecipe（slots = ui-sdk field 的 part 名；`invalid` 变体直接吃 part state）。

import type { ReactNode } from "react";
import { Field as UiField, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { classes } from "../classes.ts";
import { fieldRecipe } from "./Field.css.ts";

export interface FieldProps {
  /** 字段名（本地化）；控件的无障碍名由标签给。 */
  label: string;
  /** 标签下面的一句说明（可省；灰色小字，挂在控件的 `aria-describedby` 上）。 */
  description?: string | undefined;
  /** 错误文案（可省；有值时整个字段标成无效并把文案挂在控件上）。 */
  error?: string | undefined;
  /** 锁住字段里的控件。 */
  disabled?: boolean;
  /** 表单提交用的名字（可省；控件自己也带 `name`）。 */
  name?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 控件（`Input` / `MultilineField` / `NumberInput` / `PasswordInput` …）。 */
  children: ReactNode;
}

/**
 * 画一个字段（标签 + 控件 + 描述 / 错误）。
 * @param props - 标签、描述、错误与控件。
 * @returns 字段元素。
 */
export function Field({
  label,
  description,
  error,
  disabled = false,
  name,
  className,
  children,
}: FieldProps): ReactNode {
  return (
    <UiField
      {...(name === undefined ? {} : { name })}
      disabled={disabled}
      invalid={error !== undefined}
      data-role="field"
      className={(state) => classes(fieldRecipe(state).root, className)}
    >
      <FieldLabel className={(state) => fieldRecipe(state).label}>{label}</FieldLabel>
      {children}
      {description === undefined ? null : (
        <FieldDescription className={(state) => fieldRecipe(state).description}>
          {description}
        </FieldDescription>
      )}
      {error === undefined ? null : (
        <FieldError className={(state) => fieldRecipe(state).error}>{error}</FieldError>
      )}
    </UiField>
  );
}
