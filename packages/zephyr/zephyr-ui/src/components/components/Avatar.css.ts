// 头像：上游 `ui-primitives` 没有同名件，视觉自写（原 `Avatar.module.css`）—— 圆形（`radius.full` 配
// `corner-shape: round`）、`background.raised` 底（上游 `--dsw-alias-bg-layer-2`）、二级字色、字重 500；
// 三档 24 / 32 / 40 对应 11/16、13/20、14/22。图片没加载完之前 ui-sdk 自己用内联样式把它藏起来
// （`image` 槽只给铺满与裁切）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `avatar` 的 part 名（root / image / fallback）；设计变体 `size` 就是
// 组件 props 的尺寸档（ui-sdk 的 `avatar` part state 只有 `loadingStatus`，它的显隐由 ui-sdk 内联样式表达）。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 头像的 part（root / image / fallback）：设计变体 `size` 三档（24 / 32 / 40）。 */
export const avatarRecipe = slotsRecipe({
  slots: ["root", "image", "fallback"],
  base: {
    root: {
      position: "relative",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      flex: "none",
      boxSizing: "border-box",
      overflow: "hidden",
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.background.raised,
      color: vars.color.semantic.content.secondary,
      fontWeight: vars.typography.fontWeight.medium,
      userSelect: "none",
    },
    image: {
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      objectFit: "cover",
    },
    fallback: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: "100%",
      height: "100%",
    },
  },
  variants: {
    size: {
      sm: {
        root: {
          width: "24px",
          height: "24px",
          fontSize: vars.typography.fontSize.xs,
          lineHeight: vars.typography.lineHeight.xs,
        },
      },
      md: {
        root: {
          width: "32px",
          height: "32px",
          fontSize: vars.typography.fontSize.md,
          lineHeight: vars.typography.lineHeight.lg,
        },
      },
      lg: {
        root: {
          width: "40px",
          height: "40px",
          fontSize: vars.typography.fontSize.lg,
          lineHeight: vars.typography.lineHeight.xl,
        },
      },
    },
  },
  defaultVariants: { size: "md" },
});
