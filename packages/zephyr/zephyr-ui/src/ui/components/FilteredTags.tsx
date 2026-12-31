// 生效筛选的标签组（filter chips）：把「不是默认值」的筛选各画一枚可移除的小胶囊（对齐 GitHub 的筛选 chip）。
//
// 点 x 就把那一项重置回默认——重置怎么做是调用方的事（回调），这里只管画与转交点击；`items` 空就整组不画
// （没有生效筛选时不占位）。x 的无障碍名由调用方本地化（`removeLabel`，缺省用 `label`）。

import { X } from "lucide-react";
import type { ReactNode } from "react";
import {
  filteredTagLabelStyle,
  filteredTagRemoveStyle,
  filteredTagStyle,
  filteredTagsStyle,
} from "./FilteredTags.css.ts";
import { joinClass } from "./join-class.ts";

/** 一枚生效筛选。 */
export interface FilteredTagItem {
  /** 这一项的身份（时间 / 归档 / 子代理…）。 */
  readonly key: string;
  /** 胶囊上的文案（本地化，由调用方给）。 */
  readonly label: string;
  /** 点 x 重置这一项；不给就没有 x（只读胶囊）。 */
  readonly onRemove?: (() => void) | undefined;
  /** x 的无障碍名（如「移除 近 7 天」）；缺省用 `label`。 */
  readonly removeLabel?: string | undefined;
}

/** 生效筛选标签组的 props。 */
export interface FilteredTagsProps {
  /** 生效的筛选（空就不画）。 */
  items: readonly FilteredTagItem[];
  /** 这一组的无障碍名（可省；给了就落 `role="group"`）。 */
  label?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 根元素的 `data-role`（缺省 `filtered-tags`）。 */
  "data-role"?: string | undefined;
}

/**
 * 画一组可移除的生效筛选标签。
 * @param props - 标签项（文案 / 移除回调 / 无障碍名）、整组无障碍名、摆放类与根的身份位。
 * @returns 标签组元素；没有标签时 `null`。
 */
export function FilteredTags({
  items,
  label,
  className,
  "data-role": dataRole,
}: FilteredTagsProps): ReactNode {
  if (items.length === 0) return null;
  return (
    <div
      data-role={dataRole ?? "filtered-tags"}
      className={joinClass([filteredTagsStyle, className])}
      {...(label === undefined ? {} : { role: "group", "aria-label": label })}
    >
      {items.map((item) => (
        <span
          key={item.key}
          className={filteredTagStyle}
          data-role="filtered-tag"
          data-tag={item.key}
        >
          <span className={filteredTagLabelStyle}>{item.label}</span>
          {item.onRemove === undefined ? null : (
            <button
              type="button"
              className={filteredTagRemoveStyle}
              data-role="filtered-tag-remove"
              aria-label={item.removeLabel ?? item.label}
              onClick={item.onRemove}
            >
              <X size={12} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
