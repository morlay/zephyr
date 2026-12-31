// 排版（`typography`）：字族 / 字号 / 行高 / 字重 / 字距。单值（不进 light/dark）。
//
// 排版 role（heading / body / label / caption …）不 token 化：样式层用这些基础刻度组合（`text-styles.css.ts` 的
// `textStyle`）。字族取上游 `ui-theme/src/styles/base.css` 的内置栈（`--dsh-font-family-*-default`）。
import type { ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 排版刻度（字号 / 行高配对：xs 11/16、sm 12/16、md 13/18、lg 14/20、xl 16/24、2xl 20/28、3xl 24/32）。 */
export const typographyValues: ValueShapeOf<ThemeVars["typography"]> = {
  fontFamily: {
    sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif",
    mono: "'SF Mono', 'JetBrains Mono', 'Fira Code', Consolas, 'Liberation Mono', Menlo, Courier, 'PingFang SC', 'Microsoft YaHei'",
  },
  fontSize: {
    xs: "11px",
    sm: "12px",
    md: "13px",
    lg: "14px",
    xl: "16px",
    "2xl": "20px",
    "3xl": "24px",
  },
  lineHeight: {
    xs: "16px",
    sm: "16px",
    md: "18px",
    lg: "20px",
    xl: "24px",
    "2xl": "28px",
    "3xl": "32px",
  },
  fontWeight: {
    regular: "400",
    medium: "500",
    semibold: "600",
    bold: "700",
  },
  letterSpacing: {
    tight: "-0.01em",
    normal: "0",
  },
};
