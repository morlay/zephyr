// 轮播：ui-sdk `carousel` 的多 part 样式（slots = root / viewport / content / item / previous / next / indicator）——
// 视觉自写（原 `Carousel.module.css`）：幻灯片照本包 `ListGroup` 的卡片底座（0.5px `border.default` 描边、
// `background.surface` 底、`radius.lg`），翻页按钮照本包 `IconButton` 的 28×28 方按钮，指示点照本包 `Pagination`
// 的当前页档（主色底）；指示点与翻页按钮之间 6px 的缝取整到 `space.2`。
// 几何归 ui-sdk：视口的 `overflow` / `scroll-snap-type` 与幻灯片的 `flex-shrink` / `snap-align` 都是它写的
// 内联样式；一页一张，所以幻灯片占满视口（扣掉 content 的 8px 间距）。
// 变体吃 ui-sdk 的 part state：步进按钮 `disabled`（没有那一页）、指示点 `selected`（当前页）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 翻页按钮（上一页 / 下一页同一份）：28×28 方按钮，hover 底，focus-visible 环内缩 2px。 */
const stepBase = {
  boxSizing: "border-box",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "none",
  width: "28px",
  height: "28px",
  padding: 0,
  border: 0,
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.secondary,
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        "&:hover:not([aria-disabled='true'])": {
          background: vars.color.semantic.background.neutral.hover,
        },
      },
    },
  },
} as const;

/** 禁用 / 到头的档。 */
const inactiveState = { cursor: "not-allowed", opacity: vars.opacity.disabled } as const;

/** 轮播的 part：变体 `disabled`（步进按钮）/ `selected`（指示点）。 */
export const carouselRecipe = slotsRecipe({
  slots: ["root", "viewport", "content", "item", "previous", "next", "indicator"],
  base: {
    root: { display: "flex", flexDirection: "column", gap: vars.space["2"], minWidth: 0 },
    viewport: {
      borderRadius: vars.radius.lg,
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: vars.focusRing.offset,
        },
      },
    },
    content: { columnGap: vars.space["2"] },
    item: {
      boxSizing: "border-box",
      // 一页一张：占满视口并扣掉 content 的 8px 间距（ui-sdk 的 scroll-snap 也按这个宽度算）。
      flex: "0 0 calc(100% - 8px)",
      minWidth: 0,
      paddingBlock: vars.space["3"],
      paddingInline: vars.space["4"],
      border: `0.5px solid ${vars.color.semantic.border.default}`,
      borderRadius: vars.radius.lg,
      background: vars.color.semantic.background.surface,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
    },
    previous: stepBase,
    next: stepBase,
    indicator: {
      boxSizing: "border-box",
      width: "8px",
      height: "8px",
      padding: 0,
      border: 0,
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.border.default,
      cursor: "pointer",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: vars.focusRing.offset,
        },
      },
    },
  },
  variants: {
    disabled: { true: { previous: inactiveState, next: inactiveState } },
    // 当前页的指示点：主色（黑 / 白）底（与 Pagination 当前页同一档）。
    selected: {
      true: { indicator: { background: vars.color.semantic.background.primary.default } },
    },
  },
});

/** 翻页与指示点那一行：两端对齐。 */
export const carouselControlsStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: vars.space["2"],
});

/** 指示点组：一排居中。 */
export const carouselIndicatorsStyle = style({
  display: "inline-flex",
  alignItems: "center",
  columnGap: vars.space["2"],
});
