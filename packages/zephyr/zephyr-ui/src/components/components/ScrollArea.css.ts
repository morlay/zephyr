// 滚动区：上游 `ui-primitives` 没有同名件，视觉自写（原 `ScrollArea.module.css`）—— 8px 滚动条轨道照本包 `Slider`
// / `Progress` 的轨道档（`radius.full` 配 `corner-shape: round`），滑块用主题的滚动条档（上游
// `--dsw-alias-scrollbar-bg-l2` / `-hover-l2` → `background.neutral.default` / `.subtle`，与 `Select` 的滚动条同值）。
//
// 几何归 ui-sdk：根与视口的 `overflow`、滚动条的 `position` / 偏移、滑块的长度与位移都是 ui-sdk 写的内联样式 ——
// 这里只补它们没写的宽度、底色与圆角。滚动条的 2px 内缩小于 our 最小刻度，用 `paddingBlock` / `paddingInline`
// 的布局尺寸摆出来（不取整）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `scroll-area` 的 part 名（root / viewport / content / scrollbar / thumb /
// corner）；变体吃 part state：`orientation`（滚动条的方向，ui-sdk 落 `data-orientation`）与 `dragging`（滑块被拖）。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 滚动区的 part（root / viewport / content / scrollbar / thumb / corner）：变体 `orientation` / `dragging`。 */
export const scrollAreaRecipe = slotsRecipe({
  slots: ["root", "viewport", "content", "scrollbar", "thumb", "corner"],
  base: {
    root: {
      position: "relative",
      display: "flex",
      flexDirection: "column",
      boxSizing: "border-box",
      minWidth: 0,
      maxHeight: "240px",
    },
    viewport: {
      flex: "1 1 auto",
      boxSizing: "border-box",
      minHeight: 0,
      width: "100%",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: "-2px",
        },
      },
    },
    content: {
      display: "flex",
      flexDirection: "column",
      gap: vars.space["2"],
      minWidth: 0,
    },
    scrollbar: {
      boxSizing: "border-box",
      paddingBlock: "2px",
      paddingInline: "2px",
      borderRadius: vars.radius.full,
      cornerShape: "round",
    },
    thumb: {
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.background.neutral.default,
      "@media": {
        "(hover: hover)": {
          selectors: {
            "&:hover": { background: vars.color.semantic.background.neutral.subtle },
          },
        },
      },
    },
    corner: { background: "transparent" },
  },
  variants: {
    orientation: {
      vertical: { scrollbar: { width: "8px" } },
      horizontal: { scrollbar: { height: "8px" } },
    },
    dragging: {
      true: { thumb: { background: vars.color.semantic.background.neutral.subtle } },
    },
  },
});
