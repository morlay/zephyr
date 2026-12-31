// 单选组：视觉自写（上游 `ui-primitives` 没有同名件；ui-sdk `radio` 的 primitive 是它的行为骨架）—— 选项行照同包
// `ChoiceGroup.css.ts`（40px 起高、8 12 8 8 内距、radius.md、hover 底、选中描边 border.default、文字 14/24/500 与
// 13/20 描述），行首把序号方块换成本包的单选圆点（16px 圈 + 8px 内点，`radius.full` 配 `corner-shape: round`）。
//
// 两个 recipe 吃 ui-sdk `radio` 的 part state（`RadioState`：`checked` / `disabled`）：行 `radioRecipe`、圆点
// `radioIndicatorRecipe`；组与文字三个 `style()` 常量是静态外观。悬停 / 焦点 / 过渡走 selectors。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 悬停档的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 一组选项（上游 `.group`）：一列、4px 缝；题头 → 控件的间距归外层 `Fieldset` 的 gap。 */
export const radioGroupStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
  minWidth: 0,
  margin: 0,
  padding: 0,
});

/** 一行选项（上游 `.choice`）：设计面是单选行；变体 `checked` / `disabled` 吃 ui-sdk `radio` 的 part state。 */
export const radioRecipe = recipe({
  base: {
    display: "flex",
    alignItems: "flex-start",
    gap: vars.space["2"],
    width: "100%",
    minWidth: 0,
    minHeight: "40px",
    flexShrink: 0,
    boxSizing: "border-box",
    paddingBlock: vars.space["2"],
    paddingInlineEnd: vars.space["3"],
    paddingInlineStart: vars.space["2"],
    border: "0.5px solid transparent",
    borderRadius: vars.radius.md,
    background: "transparent",
    color: "inherit",
    font: "inherit",
    textAlign: "left",
    cursor: "pointer",
    transition: `background-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}, border-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    selectors: {
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: "-2px",
      },
    },
    "@media": {
      "(hover: hover)": {
        selectors: {
          [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
        },
      },
      "(prefers-reduced-motion: reduce)": { transition: "none" },
    },
  },
  variants: {
    // 选中：ui-sdk 落 `data-checked` + `aria-checked=true`；描边与底色同一档（与 ChoiceGroup 的选中行一致）。
    checked: {
      true: {
        borderColor: vars.color.semantic.border.default,
        background: vars.color.semantic.background.neutral.hover,
      },
    },
    // 禁用：项自身禁用落原生 disabled，组禁用只落 aria-disabled + data-disabled —— ui-sdk 的 `state.disabled` 覆盖两者。
    disabled: { true: { cursor: "default", opacity: vars.opacity.disabled } },
  },
});

/** 行首圆点（上游 `.indicator`）：16px 圈，选中时描边换主色（黑 / 白对偶）并在中心画 8px 内点。 */
export const radioIndicatorRecipe = recipe({
  base: {
    display: "grid",
    placeItems: "center",
    flex: "0 0 16px",
    boxSizing: "border-box",
    width: "16px",
    height: "16px",
    marginBlockStart: "2px",
    border: `0.5px solid ${vars.color.semantic.border.strong}`,
    borderRadius: vars.radius.full,
    cornerShape: "round",
    background: vars.color.semantic.background.surface,
    transition: `border-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    "@media": { "(prefers-reduced-motion: reduce)": { transition: "none" } },
  },
  variants: {
    checked: {
      true: {
        borderColor: vars.color.semantic.background.primary.default,
        selectors: {
          "&::after": {
            content: '""',
            gridArea: "1 / 1",
            width: "8px",
            height: "8px",
            borderRadius: vars.radius.full,
            cornerShape: "round",
            background: vars.color.semantic.background.primary.default,
          },
        },
      },
    },
  },
});

/** 行内文字列（上游 `.copy`）：吃满剩余宽度、baseline 换行。 */
export const radioGroupCopyStyle = style({
  display: "flex",
  flex: 1,
  flexWrap: "wrap",
  alignItems: "baseline",
  // 行内缝 6px 取整到 our 刻度 8（等距取大）。
  gap: vars.space["2"],
  minWidth: 0,
});

/** 选项名（上游 `.label`）：14/24/500 主字色。 */
export const radioGroupLabelStyle = style({
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  fontWeight: vars.typography.fontWeight.medium,
  color: vars.color.semantic.content.primary,
});

/** 选项说明（上游 `.description`）：13/20 三级字色。 */
export const radioGroupDescriptionStyle = style({
  display: "block",
  minWidth: 0,
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  fontWeight: vars.typography.fontWeight.regular,
});
