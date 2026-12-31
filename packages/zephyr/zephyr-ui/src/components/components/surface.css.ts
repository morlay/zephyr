// 共享浮层材质：视觉重写自上游 `ui-primitives` 的 `MenuSurface.module.css`（不再 import 上游表，token 换 our semantic）。
// 菜单族与浮层（Menu / Menubar / Select / Combobox / Autocomplete / DatePicker / Popover / NavigationMenu）共用这一份，
// 组件自己的 `*.module.css` 只写各自的排版 —— 浮层材质不在多个组件里重复。
//
// 与上游的差异（按 BATCH_RULES）：
//   · 卡片底色从 `--dsw-menu-surface-fill`（上游带 alpha 的两档）落到 our `background.raised`，模糊保留字面量
//     `blur(40px) saturate(150%)`（`backdrop-filter` 不是 token 域）；
//   · `.compact` 落成设计变体 `size="compact"`（圆角 `radius.md`；缺省 `md` = `radius.lg`）；
//   · 不挂 `anchor-name` / `position-anchor`（定位归 ui-sdk 的 popover + 内联坐标），不挂 darwin 的 `.backing` 垫底与
//     `data-menu-phase` 的进出场动画（ui-sdk 不写这两种属性）；
//   · 卡片不写 `position`（各消费方按 popover 的需要自己给 `fixed`），材质层的圆角 / 形状 `inherit` 跟着卡片变。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 材质层（上游 `.material`）：绝对铺满卡片、压到内容之下，只模糊背景不建立新的包含块。 */
export const surfaceMaterialStyle = style({
  position: "absolute",
  inset: 0,
  // 「内容之下、卡片之上」的负层叠（`isolation: isolate` 把它关在卡片自己的层叠上下文里），不是 zIndex 档位。
  zIndex: -1,
  borderRadius: "inherit",
  cornerShape: "inherit",
  background: vars.color.semantic.background.raised,
  backdropFilter: "blur(40px) saturate(150%)",
  pointerEvents: "none",
});

/** 卡片容器 recipe（上游 `.surface` / `.compact`）：缺省 `size="md"`（`radius.lg`），`compact` 换 `radius.md`。 */
export const surfaceRecipe = recipe({
  base: {
    // 材质层的 `z-index: -1` 靠这个层叠上下文才留在卡片里（上游同一手法）。
    isolation: "isolate",
    borderRadius: vars.radius.lg,
  },
  variants: {
    size: {
      md: {},
      compact: { borderRadius: vars.radius.md },
    },
  },
  defaultVariants: { size: "md" },
});
