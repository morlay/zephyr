// 生效筛选的标签组（filter chips）：每项一枚可移除的小胶囊——浅灰底 + 细描边 + 胶囊圆角，
// 文案 12/16 二级字色，右侧一个 16px 的 x。`src/ui` 面写 `var(--zui-*)` 字面量（不引 `src/theme`）。
import { style } from "@vanilla-extract/css";

/** 整组：一行、可换行、gap 8。 */
export const filteredTagsStyle = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "var(--zui-space-2)",
  minWidth: 0,
});

/** 一枚胶囊：24px 高、8px 横内距、浅灰底 + 细描边 + 胶囊圆角（`radius.full`）。 */
export const filteredTagStyle = style({
  boxSizing: "border-box",
  display: "inline-flex",
  alignItems: "center",
  gap: "var(--zui-space-1)",
  height: "24px",
  maxWidth: "100%",
  paddingInline: "var(--zui-space-2)",
  border: "1px solid var(--zui-color-semantic-border-subtle)",
  borderRadius: "var(--zui-radius-full)",
  background: "var(--zui-color-semantic-background-subtle)",
  fontSize: "var(--zui-typography-font-size-sm)",
  lineHeight: "var(--zui-typography-line-height-sm)",
  color: "var(--zui-color-semantic-content-secondary)",
});

/** 胶囊上的文案：单行截断。 */
export const filteredTagLabelStyle = style({
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

/** 移除按钮（16px 的 x）：透明底、三级字色；hover 换主字色、聚焦给焦点环。 */
export const filteredTagRemoveStyle = style({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "none",
  width: "16px",
  height: "16px",
  padding: 0,
  border: 0,
  borderRadius: "var(--zui-radius-full)",
  background: "transparent",
  color: "var(--zui-color-semantic-content-tertiary)",
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: "var(--zui-focus-ring-width) solid var(--zui-focus-ring-color)",
      outlineOffset: "1px",
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        "&:hover": { color: "var(--zui-color-semantic-content-primary)" },
      },
    },
  },
});
