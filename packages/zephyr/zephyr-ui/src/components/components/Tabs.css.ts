// 视图 tab 行：取值照上游 `ui-conversation` 的 `ConversationRoot.module.css`（`.viewTabs` / `.tab` / `.tab::after` /
// `.tabActive` / `.tabLabel`）。上游那份在业务包里，框架层不依赖业务包（红线「不认识域」），所以这几条落在本包。
// 与上游的差异两处（判据在 `style-map.ts`）：
//   1. 选中态：上游用 `.tabActive` 类，ui-sdk 把状态落成 part state（`selected`）与 `aria-selected` / `data-selected`
//      属性 → 这里是 recipe 的 `selected: true` 变体；
//   2. 上游没有禁用态；ui-sdk 的禁用 tab 仍可聚焦（tabs pattern），落 `aria-disabled` + `data-disabled` → 变体
//      补一档禁用视觉（`opacity.disabled`，与同包 Button / SegmentedControl 的禁用档一致）。
// 上游 `.tabs` 容器（`padding-left: 8px` 与窄屏的 `padding-left: 0`）不在这里：本包没有那一层容器，外距与容器内距归
// 业务容器。
//
// 上游组件变量 `--dsh-tab-hit-inline`（10px）在这里消除：按下区往两侧各伸 10px 的值直接写进布局尺寸（负外边距让
// 布局盒仍留在 25px 那一行，选中条跨满文字并越过 1px 盖住头部的分隔线）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `tabs` 的 part 名（list / tab）；变体吃 part state：`selected` / `disabled`。
// 格内文字（上游 `.tabLabel`）不是 ui-sdk 的 slot，用 `style()` 常量。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 一格 tab 的文字（上游 `.tabLabel`）：单行截断、最宽 88px。 */
export const tabsTabLabelStyle = style({
  display: "block",
  maxWidth: "88px",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

/** tab 行的 part（list / tab）：变体 `selected` / `disabled`。 */
export const tabsRecipe = slotsRecipe({
  slots: ["list", "tab"],
  base: {
    list: {
      display: "flex",
      flexWrap: "wrap",
      gap: vars.space["8"],
      minWidth: 0,
      minHeight: "25px",
    },
    tab: {
      position: "relative",
      boxSizing: "border-box",
      minHeight: "35px",
      // 按下区往上方条带的边距里伸 10px、往两侧各伸 10px（布局尺寸，不是间距刻度）。
      marginBlock: "-10px 0",
      marginInline: "-10px",
      paddingBlock: "10px 9px",
      paddingInline: "10px",
      border: "none",
      background: "transparent",
      fontFamily: "inherit",
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.xs,
      fontWeight: vars.typography.fontWeight.medium,
      color: vars.color.semantic.content.tertiary,
      cursor: "pointer",
      selectors: {
        // 选中条：跨满文字、胶囊圆角（`radius.full` 配 `corner-shape: round`，对齐上游）。
        "&::after": {
          content: '""',
          position: "absolute",
          right: "10px",
          bottom: "-1px",
          left: "10px",
          height: "2px",
          borderRadius: vars.radius.full,
          cornerShape: "round",
          background: "transparent",
        },
      },
    },
  },
  variants: {
    // 选中的 tab 用 business 蓝 —— 上游 `.tabActive` 用 `state-business-primary`（ConversationRoot 的注释明确
    // 「Selected tab is blue, not ink」：brand-primary resolves to neutral black），所以这里留在 accent、不是主色；
    // 文字与选中条同色。
    selected: {
      true: {
        tab: {
          color: vars.color.semantic.content.accent,
          selectors: { "&::after": { background: vars.color.semantic.content.accent } },
        },
      },
    },
    // 禁用的 tab 仍可聚焦（tabs pattern），只是不装作能按。
    disabled: { true: { tab: { cursor: "default", opacity: vars.opacity.disabled } } },
  },
});
