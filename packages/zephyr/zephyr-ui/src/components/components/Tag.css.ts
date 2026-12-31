// 标签：只读胶囊（可选中的那个是按钮，不是标签）。视觉重写自上游 `ui-primitives` 的 `Tag.module.css`。
// 胶囊几何固定（一档大小），配色靠设计变体 `tone`（八个档）；状态色 tint 用
// `color-mix(in srgb, <our 语义色> 10%/12%, transparent)` —— 与上游同一个 tint 浓度（warning 12%，其余 10%）。
// `data-tone` 属性保留（DOM 身份，样式不改它）。
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 状态色的 tint 底（10% 或 12% 的语义色叠透明）。 */
const tintOf = (color: string, ratio: string): string =>
  `color-mix(in srgb, ${color} ${ratio}, transparent)`;

/** 标签 recipe：`tone` 八档配色（缺省 `outline`）。 */
export const tagRecipe = recipe({
  base: {
    display: "inline-flex",
    alignItems: "center",
    borderRadius: vars.radius.full,
    cornerShape: "round",
    paddingBlock: "1px",
    paddingInline: vars.space["2"],
    fontSize: vars.typography.fontSize.xs,
    lineHeight: vars.typography.lineHeight.md,
    fontWeight: vars.typography.fontWeight.medium,
    whiteSpace: "nowrap",
  },
  variants: {
    tone: {
      // 细描边 + 三级文字：只读的缺省档。
      outline: {
        border: `0.5px solid ${vars.color.semantic.border.strong}`,
        color: vars.color.semantic.content.tertiary,
      },
      // 反色填充：一组里只有一个，标出当前选中。
      solid: {
        background: vars.color.semantic.content.primary,
        color: vars.color.semantic.background.raised,
      },
      // 平台灰填充：没有状态含义的中性事实。
      neutral: {
        background: vars.color.semantic.background.subtle,
        color: vars.color.semantic.content.secondary,
      },
      // 只有文字、没有填充：比 neutral 更轻的事实。
      quiet: { color: vars.color.semantic.content.tertiary },
      // 绿色 tint：健康 / 已启用。
      success: {
        background: tintOf(vars.color.semantic.content.success, "10%"),
        color: vars.color.semantic.content.success,
      },
      // 蓝色 tint：信息分类，不是健康度。
      info: {
        background: tintOf(vars.color.semantic.content.accent, "10%"),
        color: vars.color.semantic.content.accent,
      },
      // 琥珀 tint：需要注意，还不是失败（上游这一档是 12%）。
      warning: {
        background: tintOf(vars.color.semantic.content.warning, "12%"),
        color: vars.color.semantic.content.warning,
      },
      // 红色 tint：失败。
      danger: {
        background: tintOf(vars.color.semantic.content.danger, "10%"),
        color: vars.color.semantic.content.danger,
      },
    },
  },
  defaultVariants: { tone: "outline" },
});
