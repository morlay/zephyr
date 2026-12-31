// 列表分组：上游 `ui-primitives` 没有同名件，视觉自写（原 `ListGroup.module.css`）—— 外框照布局原语的卡片底座
// （描边 + `radius.lg` 圆角 + `background.base` 底），分组头是浅底小标题条（`background.surface` 底 + 一条
// `border.subtle` 分隔线），组内的行自己画分隔线。token 换 our semantic：上游 `--dsw-alias-border-l1` →
// `border.subtle`、`--dsw-alias-bg-base` → `background.base`、`--dsw-alias-bg-layer-1` → `background.surface`、
// `--dsw-radius-lg` → `radius.lg`。
//
// `flex: none` 是必须的：这一块会被放进滚动区（`Stack scroll` 那个 flex 列）里，而按 CSS 规范 **`overflow`
// 不是 `visible` 的 flex 子项，其自动最小尺寸是 0**（`min-height: auto` 不再等于内容高度），于是它会被 flex
// 收缩到容器高度、组里的长内容被 `overflow: hidden` 裁掉 —— 外层滚动区反而看不到溢出、滚不动。给它
// `flex: none` 就保持内容高度，溢出交给滚动区（判据 `list-group.styles`）。
//
// 纯静态（没有 ui-sdk part state / slots）：五个 `style()` 常量。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 外框（上游 `.group`）：卡片底座 + `overflow: hidden` 让圆角裁切；`flex: none` 见文件头的说明。 */
export const listGroupStyle = style({
  flex: "none",
  minWidth: 0,
  boxSizing: "border-box",
  border: `1px solid ${vars.color.semantic.border.subtle}`,
  borderRadius: vars.radius.lg,
  background: vars.color.semantic.background.base,
  overflow: "hidden",
});

/** 分组头（上游 `.head`）：浅底小标题条，内距 8 / 16 与行头同一个左内距，底下一条分隔线。 */
export const listGroupHeadStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: vars.space["2"],
  paddingBlock: vars.space["2"],
  paddingInline: vars.space["4"],
  background: vars.color.semantic.background.surface,
  borderBottom: `1px solid ${vars.color.semantic.border.subtle}`,
});

/** 分组头的小标题（上游 `.title`）：12/16/600 二级字色、单行截断。 */
export const listGroupTitleStyle = style({
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.xs,
  fontWeight: vars.typography.fontWeight.semibold,
  letterSpacing: "0.02em",
  color: vars.color.semantic.content.secondary,
});

/** 分组头右侧的计数 / 动作（上游 `.meta`）：11/16 三级字色。 */
export const listGroupMetaStyle = style({
  flex: "none",
  display: "inline-flex",
  alignItems: "center",
  gap: vars.space["2"],
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  color: vars.color.semantic.content.tertiary,
});

/** 组内的行（上游 `.body`）：竖列，行自己画分隔线。 */
export const listGroupBodyStyle = style({
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
});
