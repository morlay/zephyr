// 座位按钮：ui-sdk `button` 的一个 recipe（根）+ 三个 `style()` 常量（图标槽 / 标签 / 箭头）——
// 几何逐条照上游 `ui-agent-preset` 的 `AgentPresetSeat.module.css` 的 `.seat`（原 `SeatButton.module.css`）：
// 28px 高、`0 8px` 内距、`radius.sm` 圆角（上游就是 sm 圆角，不是胶囊，不需要 `corner-shape: round`），
// 标签以省略号收窄，图标与箭头贴住剩余文本。
// 变体吃 ui-sdk `button` 的 part state `disabled` / `pending`（ui-sdk 在 focusableWhenDisabled 与 pending 下
// 只落 `aria-disabled`）：禁用把字色降到 `content.disabled`（上游 `--dsw-alias-label-quaternary` 未定义 token 的
// 照抄引用换成 our 同义档）。展开态仍由 props `expanded` 驱动（`seatButtonExpandedStyle`），与
// `&[aria-expanded="true"]` 同一条底色。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 悬停档的挡板：禁用（原生 disabled 或 focusableWhenDisabled 的 aria-disabled）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 展开 / 悬停的同一档底色（上游 `interactive-bg-hover`）。 */
const activeFill = vars.color.semantic.background.neutral.hover;

/** 座位 recipe：`disabled` / `pending` 吃 ui-sdk `button` 的 part state。 */
export const seatButtonRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "inline-flex",
    alignItems: "center",
    gap: vars.space["1"],
    minWidth: 0,
    maxWidth: "min(100%, 240px)",
    minHeight: "28px",
    paddingBlock: 0,
    paddingInline: vars.space["2"],
    border: "none",
    borderRadius: vars.radius.sm,
    background: "transparent",
    color: vars.color.semantic.content.primary,
    fontSize: vars.typography.fontSize.md,
    lineHeight: vars.typography.lineHeight.lg,
    fontWeight: vars.typography.fontWeight.medium,
    whiteSpace: "nowrap",
    cursor: "pointer",
    selectors: {
      '&[aria-expanded="true"]': { background: activeFill },
    },
    "@media": {
      "(hover: hover)": {
        selectors: { [`&:hover${liveGate}`]: { background: activeFill } },
      },
    },
  },
  variants: {
    // 禁用与 pending 同一档：ui-sdk 的两种禁用落点都归 `state.disabled`；动作在跑（pending）同样不可再按。
    disabled: { true: { cursor: "default", color: vars.color.semantic.content.disabled } },
    pending: { true: { cursor: "default", color: vars.color.semantic.content.disabled } },
  },
});

/** 展开态的底色（props `expanded` 驱动，与 `&[aria-expanded="true"]` 同一条）。 */
export const seatButtonExpandedStyle = style({ background: activeFill });

/** 图标槽：直接是 flex item（上游给图标自己挂类）—— 套一层按基线对齐会让图标在 inline-flex 里偏。 */
export const seatButtonIconStyle = style({
  display: "inline-flex",
  alignItems: "center",
  flex: "none",
  color: vars.color.semantic.content.primary,
});

/** 座位上的文本：放不下就以省略号收窄；窄容器（composer 行）里视觉隐藏但仍在可访问性树里。 */
export const seatButtonLabelStyle = style({
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  "@container": {
    "(max-width: 620px)": {
      position: "absolute",
      width: "1px",
      height: "1px",
      overflow: "hidden",
      clipPath: "inset(50%)",
      whiteSpace: "nowrap",
    },
  },
});

/** 尾部箭头：`inline-flex` 而不是 `inline`（inline 会在 svg 下留 baseline descent，箭头顶得不在 28px 里居中）。 */
export const seatButtonChevronStyle = style({
  display: "inline-flex",
  flex: "0 0 auto",
  color: vars.color.semantic.content.tertiary,
});
