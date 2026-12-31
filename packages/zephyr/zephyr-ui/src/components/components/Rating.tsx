// 评分：一排星，点第 n 颗给 n 分（`value` 由调用方持有）。
// 单选语义（根是 `role=radiogroup`，每颗星一个 `role=radio` 与一个原生 radio 参与表单）、方向键走位、
// 悬停预览与只读档（`role=img`）都由 `@ui-sdk/react/rating` 绑定。
// 视觉自写（上游 `ui-primitives` 没有同名件）：星形用 CSS 的 `clip-path` 画（主题精灵里没有 star 字形），
// 填充档挂 ui-sdk 的 `data-filled` / `data-partial`，悬停预览挂 `data-highlighted`。

import type { ReactNode } from "react";
import { Rating as UiRating } from "@ui-sdk/react/rating";
import { classes } from "../classes.ts";
import { ratingStyle } from "./Rating.css.ts";

export interface RatingProps {
  /** 当前分数（0 表示没评）；控件完全受控。 */
  value: number;
  /** 请求的下一个分数。 */
  onChange: (next: number) => void;
  /** 这一排星的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 最多几颗星；缺省 5。 */
  max?: number;
  /** 是否拒绝打分（星仍留在无障碍树里）。 */
  disabled?: boolean;
  /** 只读：看得到分数，改不了（根换成 `role=img`）。 */
  readOnly?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一排评分星。
 * @param props - 当前分数、回调、无障碍名与星数。
 * @returns 一排星（根是 radiogroup 或只读的 img）。
 */
export function Rating({
  value,
  onChange,
  label,
  max = 5,
  disabled = false,
  readOnly = false,
  className,
}: RatingProps): ReactNode {
  return (
    <UiRating
      value={value}
      onValueChange={(next) => {
        // ui-sdk 的 deselectable 档会给 null（清空），本包当作 0 分（没评）。
        onChange(next ?? 0);
      }}
      max={max}
      disabled={disabled}
      readOnly={readOnly}
      aria-label={label}
      data-role="rating"
      className={classes(ratingStyle, className)}
    />
  );
}
