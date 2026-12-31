// 分页：ui-sdk `pagination` 的多 part 样式（slots = root / list / item / link / previous / next / ellipsis）——
// 视觉自写（原 `Pagination.module.css`）：页码与步进按钮照本包 `IconButton.css.ts` 的 28×28 方按钮
// （`radius.sm`、hover 底、三级字色），当前页给主色（黑 / 白）底 + 主色上的前景，省略号不可点、三级字色。
// 变体吃 ui-sdk 的 part state：链接的 `current`（当前页）、步进按钮的 `disabled`（到头或整体禁用）。
// 链接的禁用落点是 `aria-disabled` 属性（ui-sdk 对它只落属性不落原生 disabled），走 `&[aria-disabled="true"]`
// 选择器；同一条视觉也写进 step 的 `disabled` 变体。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（原生 disabled 或 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 页码与步进按钮的同一档 28×28 方按钮（照 IconButton：`radius.sm`、透明底、三级字色）。 */
const stepBase = {
  boxSizing: "border-box",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: "28px",
  height: "28px",
  paddingBlock: 0,
  paddingInline: vars.space["2"],
  border: 0,
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.tertiary,
  fontFamily: "inherit",
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  fontVariantNumeric: "tabular-nums",
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: vars.focusRing.offset,
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        [`&:hover${liveGate}`]: {
          background: vars.color.semantic.background.neutral.hover,
          color: vars.color.semantic.content.secondary,
        },
      },
    },
  },
} as const;

/** 当前页的档：主色（黑 / 白）底 + 主色上的前景（上游 Button 的 primary 档同值），悬停也留在这一档。 */
const currentPage = {
  background: vars.color.semantic.background.primary.default,
  color: vars.color.semantic.content.onPrimary,
  "@media": {
    "(hover: hover)": {
      selectors: {
        [`&:hover${liveGate}`]: {
          background: vars.color.semantic.background.primary.default,
          color: vars.color.semantic.content.onPrimary,
        },
      },
    },
  },
} as const;

/** 禁用档：原生 disabled 与 `aria-disabled` 同一对视觉。 */
const inactiveState = {
  cursor: "default",
  opacity: vars.opacity.disabled,
} as const;

/** 分页的 part：变体 `current`（link）/ `disabled`（previous / next）。 */
export const paginationRecipe = slotsRecipe({
  slots: ["root", "list", "item", "link", "previous", "next", "ellipsis"],
  base: {
    root: { display: "flex", minWidth: 0 },
    list: {
      display: "flex",
      alignItems: "center",
      // 2px 的缝小于 our 最小刻度，用布局尺寸给（不取整）。
      columnGap: "2px",
      margin: 0,
      padding: 0,
      listStyle: "none",
    },
    item: { display: "flex", flex: "none" },
    link: {
      ...stepBase,
      selectors: {
        ...stepBase.selectors,
        '&[aria-disabled="true"]': inactiveState,
      },
    },
    previous: stepBase,
    next: stepBase,
    ellipsis: {
      boxSizing: "border-box",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minWidth: "28px",
      height: "28px",
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      userSelect: "none",
    },
  },
  variants: {
    current: { true: { link: currentPage } },
    disabled: {
      true: { previous: inactiveState, next: inactiveState },
    },
  },
});
