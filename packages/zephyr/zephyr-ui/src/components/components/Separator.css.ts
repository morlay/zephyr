// 分隔线：没有上游同名件，视觉自写 —— dsh 的线是 0.5px 的 `--dsw-alias-border-l2`（上游
// `ConfigField.module.css` 的行间分隔 `border-top` 与 `SearchField.module.css` 的底边都用它）。
// 水平线只画一条上边（元素本身零高），竖线只画一条左边（零宽）；`decorative` 只改 role，视觉不变。
//
// 变量走主题契约（`vars.design.color.alias.border.l2` → `var(--dsw-alias-border-l2)`）：不手写变量名，
// 拼错在类型层就红；取值由上游 8 张主题样式表在运行期提供。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 线本身：不参与 flex 伸缩、去掉按钮 / 分隔元素的默认边框。 */
export const separator = style({ flex: "none", border: 0 });

/** 水平线：占满宽，只画一条上边。 */
export const horizontal = style({
  width: "100%",
  borderBlockStart: `0.5px solid ${vars.design.color.alias.border.l2}`,
});

/** 竖线：撑满高（至少 16px），只画一条左边。 */
export const vertical = style({
  alignSelf: "stretch",
  minHeight: 16,
  borderInlineStart: `0.5px solid ${vars.design.color.alias.border.l2}`,
});
