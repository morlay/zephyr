// 可调分栏：ui-sdk `resizable` 的多 part 样式（slots = root / panel / handle）——
// 视觉自写（原 `Resizable.module.css`）：6px 把手，中间一条 1px 分隔线（`border.default` = 上游 `border-l2`），
// hover / 拖动 / 键盘高亮换主色（`background.primary.default`，黑 / 白），禁用 `opacity.disabled`。
// 面板的 flex / min-width / min-height 与把手的 `flex: none` 归 ui-sdk 的内联样式；这里只补它没写的。
// 变体吃 ui-sdk 的 part state：`orientation` / `disabled` / `dragging` / `hovering`（handle）与 `collapsed`（panel）。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（ui-sdk 在把手上落 `data-disabled`）时伪类仍会命中，这里挡住。 */
const liveGate = ":not([data-disabled])";

/** 把手中缝（分隔线）：胶囊圆角（`radius.full` 配 `corner-shape: round`）。 */
const handleBar = {
  content: '""',
  borderRadius: vars.radius.full,
  cornerShape: "round",
  background: vars.color.semantic.border.default,
  transition: `background-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
} as const;

/** 可调分栏的 part（root / panel / handle）：变体 `orientation` / `disabled` / `dragging` / `hovering` / `collapsed`。 */
export const resizableRecipe = slotsRecipe({
  slots: ["root", "panel", "handle"],
  base: {
    root: { minWidth: 0, minHeight: 0 },
    panel: { overflow: "auto", minWidth: 0, minHeight: 0 },
    handle: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "transparent",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: "-2px",
        },
        "&::after": handleBar,
      },
      "@media": {
        "(hover: hover)": {
          selectors: {
            [`&:hover${liveGate}::after`]: {
              background: vars.color.semantic.background.primary.default,
            },
          },
        },
        "(prefers-reduced-motion: reduce)": {
          selectors: { "&::after": { transition: "none" } },
        },
      },
    },
  },
  variants: {
    orientation: {
      horizontal: {
        handle: {
          width: "6px",
          cursor: "col-resize",
          selectors: { "&::after": { width: "1px", height: "100%" } },
        },
      },
      vertical: {
        handle: {
          height: "6px",
          cursor: "row-resize",
          selectors: { "&::after": { width: "100%", height: "1px" } },
        },
      },
    },
    disabled: {
      true: { handle: { cursor: "default", opacity: vars.opacity.disabled } },
    },
    dragging: {
      true: {
        handle: {
          selectors: { "&::after": { background: vars.color.semantic.background.primary.default } },
        },
      },
    },
    hovering: {
      true: {
        handle: {
          selectors: { "&::after": { background: vars.color.semantic.background.primary.default } },
        },
      },
    },
    collapsed: { true: { panel: { overflow: "hidden" } } },
  },
});
