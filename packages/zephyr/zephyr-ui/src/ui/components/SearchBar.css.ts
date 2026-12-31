// 搜索条（列表页顶部那一条）：框里是「生效筛选的标签 + 输入」，框外右侧挂动作。
// 框的外壳与 `Input.css.ts` 的 `inputWrapStyle` 同一档（32px 高 / 0.5px 强描边 / `radius.md` / `background.surface` 底，
// 聚焦时描边换 `border.accent`）——因为「标签与输入同一个框」要求框在这里而不是在 `Input` 上（输入走 `bare` 档）。
// `src/ui` 面写 `var(--zui-*)` 字面量（不引 `src/theme`），名字正确性由 `theme/__tests__/tokens.spec.ts` 钉住。
import { globalStyle, style } from "@vanilla-extract/css";

/** 搜索条：一行（align center、gap 8、不被压缩），框吃掉剩下的宽。 */
export const searchBarStyle = style({
  display: "flex",
  alignItems: "center",
  gap: "var(--zui-space-2)",
  flex: "none",
  minWidth: 0,
});

/** 框（tags + 输入同一个框）：32px 高、8px 横内距、0.5px 强描边、`radius.md`、控件底；聚焦时描边换聚焦蓝。 */
export const searchBoxStyle = style({
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  gap: "var(--zui-space-2)",
  flex: "1 1 auto",
  minWidth: 0,
  height: "32px",
  paddingInline: "var(--zui-space-2)",
  border: "0.5px solid var(--zui-color-semantic-border-strong)",
  borderRadius: "var(--zui-radius-md)",
  background: "var(--zui-color-semantic-background-surface)",
  selectors: {
    "&:focus-within": { borderColor: "var(--zui-color-semantic-border-accent)" },
  },
});

/** 框外的动作（可省）：不收缩、贴右、gap 8。 */
export const searchActionsStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: "var(--zui-space-2)",
  flex: "none",
});

// 框里的清空由右侧那个按钮负责，原生那个叉不要（与 `Input` 的搜索框同一口径）。
globalStyle(`${searchBoxStyle} input::-webkit-search-cancel-button`, { display: "none" });
