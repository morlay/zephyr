// 布局原语的档位：几何只有这一套，四个原语与消费方都从这里取，页面不写数值。
// 档位名 → 类名的查表在下面（类名来自 `layout.css.ts`）。

import {
  alignCenterStyle,
  alignEndStyle,
  alignStartStyle,
  gap0Style,
  gap10Style,
  gap12Style,
  gap14Style,
  gap16Style,
  gap24Style,
  gap2Style,
  gap4Style,
  gap6Style,
  gap8Style,
  gapWideStyle,
  justifyBetweenStyle,
  justifyCenterStyle,
  justifyEndStyle,
  padBlockingStyle,
  padBodyStyle,
  padCardStyle,
  padPageStyle,
  padRowStyle,
  sizeBaseStyle,
  sizeLgStyle,
  sizeMdStyle,
  sizeSmStyle,
  sizeXsStyle,
  strongStyle,
  toneDangerStyle,
  tonePrimaryStyle,
  toneSecondaryStyle,
  toneTertiaryStyle,
  weightMediumStyle,
} from "./layout.css.ts";

// 间距档（px）：2/4/6/8 是行内与字段内的尺度，12/14/16 是区块之间的尺度，24 是「题与题 / 页面块与块」那一档
// （展开的长表单要呼吸感：题间 24，上游一级页面的块间同量级）。
export type LayoutGap = 0 | 2 | 4 | 6 | 8 | 10 | 12 | 14 | 16 | 24 | "wide";

// 交叉轴对齐：`stretch`（缺省）让列里子项撑满、行里子项等高。
export type LayoutAlign = "stretch" | "start" | "center" | "end";

// 主轴分布：`between` 用于"左列文本 + 右侧控件"那一行，`end` 用于贴右（分页）。
export type LayoutJustify = "start" | "center" | "between" | "end";

// 内距档：`card` = 模式卡片那档，`body` = 卡片内容那档，`page` / `row` / `blocking` 见 `layout.css.ts`。
export type LayoutPad = "none" | "card" | "body" | "page" | "row" | "blocking";

// 文本字号档：11 / 12 / 13 / 14 / 16px。
export type TextSize = "xs" | "sm" | "md" | "base" | "lg";

// 文本颜色档。
export type TextTone = "primary" | "secondary" | "tertiary" | "danger";

// 文本字重档。
export type TextWeight = "medium" | "strong";

/** 间距档 → 类名（`wide` 是两轴不同间距的那一档，另给）。 */
const GAP_STYLES: Readonly<Record<Exclude<LayoutGap, "wide">, string>> = {
  0: gap0Style,
  2: gap2Style,
  4: gap4Style,
  6: gap6Style,
  8: gap8Style,
  10: gap10Style,
  12: gap12Style,
  14: gap14Style,
  16: gap16Style,
  24: gap24Style,
};

/**
 * 间距档 → 类名。
 * @param gap - 间距档。
 * @returns 类名；没给档位时是 `undefined`。
 */
export function gapClass(gap?: LayoutGap): string | undefined {
  if (gap === undefined) return undefined;
  return gap === "wide" ? gapWideStyle : GAP_STYLES[gap];
}

/**
 * 交叉轴对齐档 → 类名。
 * @param align - 对齐档。
 * @returns 类名；没给档位或 `stretch`（缺省）时是 `undefined`。
 */
export function alignClass(align?: LayoutAlign): string | undefined {
  if (align === undefined || align === "stretch") return undefined;
  if (align === "start") return alignStartStyle;
  return align === "center" ? alignCenterStyle : alignEndStyle;
}

/**
 * 主轴分布档 → 类名。
 * @param justify - 分布档。
 * @returns 类名；没给档位或 `start`（缺省）时是 `undefined`。
 */
export function justifyClass(justify?: LayoutJustify): string | undefined {
  if (justify === undefined) return undefined;
  if (justify === "between") return justifyBetweenStyle;
  if (justify === "end") return justifyEndStyle;
  return justify === "center" ? justifyCenterStyle : undefined;
}

/**
 * 内距档 → 类名。
 * @param pad - 内距档。
 * @returns 类名；没给档位或 `none` 时是 `undefined`。
 */
export function padClass(pad?: LayoutPad): string | undefined {
  if (pad === undefined || pad === "none") return undefined;
  if (pad === "card") return padCardStyle;
  if (pad === "body") return padBodyStyle;
  if (pad === "page") return padPageStyle;
  return pad === "row" ? padRowStyle : padBlockingStyle;
}

/**
 * 字号档 → 类名。
 * @param size - 字号档。
 * @returns 类名；没给档位时是 `undefined`。
 */
export function sizeClass(size?: TextSize): string | undefined {
  if (size === undefined) return undefined;
  if (size === "xs") return sizeXsStyle;
  if (size === "sm") return sizeSmStyle;
  if (size === "md") return sizeMdStyle;
  return size === "base" ? sizeBaseStyle : sizeLgStyle;
}

/**
 * 字色档 → 类名。
 * @param tone - 字色档。
 * @returns 类名；没给档位时是 `undefined`。
 */
export function toneClass(tone?: TextTone): string | undefined {
  if (tone === undefined) return undefined;
  if (tone === "primary") return tonePrimaryStyle;
  if (tone === "secondary") return toneSecondaryStyle;
  return tone === "tertiary" ? toneTertiaryStyle : toneDangerStyle;
}

/**
 * 字重档 → 类名。
 * @param weight - 字重档。
 * @returns 类名；没给档位时是 `undefined`。
 */
export function weightClass(weight?: TextWeight): string | undefined {
  if (weight === undefined) return undefined;
  return weight === "medium" ? weightMediumStyle : strongStyle;
}
