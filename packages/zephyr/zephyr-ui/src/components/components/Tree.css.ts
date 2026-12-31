// 树：ui-sdk `tree` 的多 part 样式（slots = root / item / label / indicator / group）——
// 视觉自写（原 `Tree.module.css`）：行照上游 `Menu.module.css` 的行档（34px 起高、8/8 内距、`radius.md`、13/20），
// 缩进靠 `group` 的内距（不读 ui-sdk 的层级变量），叶子行也有 16px 占位把文字与分支行对齐。
// 变体吃 ui-sdk `tree` 的 part state：`selected` / `current` / `disabled` / `expanded`（行）、`expanded`（组）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 树的 part（root / item / label / indicator / group）：变体 `selected` / `current` / `disabled` / `expanded`。 */
export const treeRecipe = slotsRecipe({
  slots: ["root", "item", "label", "indicator", "group"],
  base: {
    root: { display: "flex", flexDirection: "column", gap: 0, minWidth: 0 },
    item: { display: "flex", flexDirection: "column", minWidth: 0 },
    label: {
      boxSizing: "border-box",
      display: "flex",
      alignItems: "center",
      gap: vars.space["1"],
      minHeight: "34px",
      paddingBlock: vars.space["2"],
      paddingInline: vars.space["2"],
      borderRadius: vars.radius.md,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      cursor: "pointer",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: "-2px",
        },
      },
      "@media": {
        "(hover: hover)": {
          selectors: { "&:hover": { background: vars.color.semantic.background.neutral.hover } },
        },
      },
    },
    indicator: {
      flex: "none",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: "16px",
      height: "16px",
      color: vars.color.semantic.content.tertiary,
    },
    group: {
      display: "flex",
      flexDirection: "column",
      gap: 0,
      paddingInlineStart: vars.space["4"],
    },
  },
  variants: {
    // 选中行铺 hover 底（上游 data-selected 那条）。
    selected: {
      true: { label: { background: vars.color.semantic.background.neutral.hover } },
    },
    // 当前项的行：主字色 + 500（主色是黑 / 白，光换色相区分不开普通行——普通行本就是主字色，靠字重标出）。
    current: {
      true: {
        label: {
          color: vars.color.semantic.content.primary,
          fontWeight: vars.typography.fontWeight.medium,
        },
      },
    },
    disabled: {
      true: { label: { cursor: "not-allowed", opacity: vars.opacity.disabled } },
    },
    // 展开的分支：箭头转 90°；合着的组不显示（ui-sdk 也写 `hidden` 属性，这里只是同一条视觉）。
    expanded: {
      true: { indicator: { transform: "rotate(90deg)" } },
      false: { group: { display: "none" } },
    },
  },
});

/** 叶子行的 16px 占位：让叶子行的文字与分支行对齐。 */
export const treeSpacerStyle = style({ flex: "none", width: "16px", height: "16px" });

/** 行上的文字：吃满剩余宽度、单行截断。 */
export const treeTextStyle = style({
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
