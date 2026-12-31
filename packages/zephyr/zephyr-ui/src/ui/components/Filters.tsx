// 筛选器组：列表头（`ListHeader` 的 `filters` 槽）与任何「一排筛选项」的地方共用——
// 布局（换行 / 对齐 / 间距）与无障碍身份（`role="group"` + `aria-label`）收在这里，页面只放控件。

import type { ReactNode } from "react";
import { filtersStyle } from "./Filters.css.ts";
import { joinClass } from "./join-class.ts";

/** 筛选器组的 props。 */
export interface FiltersProps {
  /** 这一组的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 筛选项（下拉 / 勾选框…）。 */
  children?: ReactNode;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 根元素的 `data-role`（缺省 `filters`）。 */
  "data-role"?: string | undefined;
}

/**
 * 画一组筛选控件（一行、可换行）。
 * @param props - 无障碍名、控件、摆放类与根的身份位。
 * @returns 筛选器组元素。
 */
export function Filters({
  label,
  children,
  className,
  "data-role": dataRole,
}: FiltersProps): ReactNode {
  return (
    <div
      role="group"
      aria-label={label}
      data-role={dataRole ?? "filters"}
      className={joinClass([filtersStyle, className])}
    >
      {children}
    </div>
  );
}
