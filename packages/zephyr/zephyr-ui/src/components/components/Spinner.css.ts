// 加载指示：视觉重写自上游 `ui-primitives` 的 `StateDot.module.css` 的 `ongoing` 档（14px 环 + 双半环呼吸 + 整体旋转），
// 不再 import 上游表；DOM 照上游 `StateDot.tsx` 的 `OngoingLoader`（框架层不能引上游 tsx）。
// 与上游差两处：不接 `size`（固定 14px，两个长度按 24 单位换算后写死）；不做动画相位同步（上游的 `--dsh-state-dot-phase`
// 要让多个 loader 同相，这里各转各的）。
// 两个长度（上游的 `--dsh-state-dot-stroke` / `-inset` 组件变量在此消除）：stroke = 14 / 12、inset = 14 / 16。
// 循环动画的周期 1.5s 与 ease-in-out 落字面量：它是循环周期，不是过渡时长，与 our motion 档（120/160/240ms）不同量级。
// 纯静态（没有 ui-sdk part state）：五个 `style()` 常量 + `globalStyle` 的后代 / 媒体规则。
import { globalStyle, keyframes, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 环的线宽（上游 24 单位里 2 单位：14 / 12）。 */
const STROKE = "calc(14px / 12)";

/** 环的外缘内缩（上游 24 单位里 1.5 单位：14 / 16）。 */
const INSET = "calc(14px / 16)";

/** 三个动画共用一个周期（上游 1.5s）。 */
const PERIOD = "1.5s";

const rotate = keyframes({ to: { transform: "rotate(360deg)" } });

// 窗里未旋转时露 135°，转到 99° 露 36°、转到 62.5° 露 72.5°：两个窗合起来静止 72°、峰值 145°。
const breatheLeft = keyframes({
  "0%, 100%": { transform: "rotate(99deg)" },
  "50%": { transform: "rotate(62.5deg)" },
});

const breatheRight = keyframes({
  "0%, 100%": { transform: "rotate(-99deg)" },
  "50%": { transform: "rotate(-62.5deg)" },
});

/** 加载指示的外框（14px 方盒，绝对定位的环层以它为定位基准）。 */
export const spinnerStyle = style({
  position: "relative",
  display: "inline-block",
  flex: "none",
  width: "14px",
  height: "14px",
  color: vars.color.semantic.content.tertiary,
});

/** 底环（淡一档：用 color-mix 表达 25% 的浓度，不写 opacity 字面量）。 */
export const spinnerTrackStyle = style({
  position: "absolute",
  boxSizing: "border-box",
  border: `${STROKE} solid currentColor`,
  borderRadius: vars.radius.full,
  cornerShape: "round",
  inset: INSET,
  borderColor: "color-mix(in srgb, currentColor 25%, transparent)",
});

/** 旋转层（三个动画里只有它转整圈）。 */
export const spinnerRotorStyle = style({
  position: "absolute",
  inset: "0",
  animation: `${rotate} ${PERIOD} linear infinite`,
  willChange: "transform",
});

/** 半环窗（左 / 右各 50% 宽，overflow 裁掉窗外那半）。 */
export const spinnerClipStyle = style({
  position: "absolute",
  top: "0",
  width: "50%",
  height: "100%",
  overflow: "hidden",
  selectors: {
    '&[data-side="left"]': { left: "0" },
    '&[data-side="right"]': { right: "0" },
  },
});

/** 半环（整圆的两个相邻边上色，被两个窗各裁一半）。 */
export const spinnerArcStyle = style({
  position: "absolute",
  boxSizing: "border-box",
  border: `${STROKE} solid currentColor`,
  borderRadius: vars.radius.full,
  cornerShape: "round",
  top: INSET,
  width: `calc(200% - 2 * ${INSET})`,
  height: `calc(100% - 2 * ${INSET})`,
  // forced colors 会把两条透明边重涂、把两个半环窗合成整环：保住作者色，系统前景在下面的媒体查询里给。
  forcedColorAdjust: "none",
  willChange: "transform",
});

// 两条半环各自的静息朝向、上色边与呼吸动画（后代选择器走 globalStyle）。
globalStyle(`${spinnerClipStyle}[data-side="left"] ${spinnerArcStyle}`, {
  left: INSET,
  borderTopColor: "currentColor",
  borderRightColor: "transparent",
  borderBottomColor: "transparent",
  borderLeftColor: "currentColor",
  transform: "rotate(81deg)",
  animation: `${breatheLeft} ${PERIOD} ease-in-out infinite`,
});

globalStyle(`${spinnerClipStyle}[data-side="right"] ${spinnerArcStyle}`, {
  right: INSET,
  borderTopColor: "currentColor",
  borderRightColor: "currentColor",
  borderBottomColor: "transparent",
  borderLeftColor: "transparent",
  transform: "rotate(-81deg)",
  animation: `${breatheRight} ${PERIOD} ease-in-out infinite`,
});

// 高对比配色里两条上色边走系统前景，两条透明边保持透明（旋转 / 呼吸的半环仍然可见）。
globalStyle(`${spinnerClipStyle}[data-side="left"] ${spinnerArcStyle}`, {
  "@media": {
    "(forced-colors: active)": {
      borderTopColor: "CanvasText",
      borderLeftColor: "CanvasText",
    },
  },
});

globalStyle(`${spinnerClipStyle}[data-side="right"] ${spinnerArcStyle}`, {
  "@media": {
    "(forced-colors: active)": {
      borderTopColor: "CanvasText",
      borderRightColor: "CanvasText",
    },
  },
});

// 减少动效时停住三个动画（与上游同一个媒体查询）。
globalStyle(
  `${spinnerRotorStyle}, ${spinnerClipStyle}[data-side="left"] ${spinnerArcStyle}, ${spinnerClipStyle}[data-side="right"] ${spinnerArcStyle}`,
  {
    "@media": {
      "(prefers-reduced-motion: reduce)": { animation: "none", willChange: "auto" },
    },
  },
);
