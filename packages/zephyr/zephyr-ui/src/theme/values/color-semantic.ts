// 语义颜色（`color.semantic.<property>.<semantic>.<role>`）：**单值**（不进 light/dark）。
//
// 语义集合是我们自己的：background / content / border 三组 + 语义色（neutral / primary / accent / danger /
// warning / success / info）+ M3 风格的 on-* 前景。**主色是 primary（中性黑 / 白对偶，gray.12 两侧）**，
// **accent 是 business / link 蓝**（不是主色）：
//   · primary = 主操作 / 选中 / 当前 / 指示器这类「主色」角色（对齐上游 `brand-primary` / `button-primary-fill` /
//     `label-primary-foreground`：浅色黑底白字、深色白底黑字）；
//   · accent = focus 环（`border.focus`）、输入框 focus 边框（`border.accent`）、链接（`content.link` /
//     `linkHover`）、business / 信息高亮（`content.accent`、`background.accent.*`、`background.selection`）、
//     蓝底上的字（`content.onAccent`）——对应上游 `state-business-*` / `link`。
// 取值按 12 步语义分配（见 `values/color-scale.ts`）：
//   1 app 底 / 2 弱化底（subtle、sunken、skeleton、各语义 subtle 底）/ 3 控件底（surface、raised）/
//   4 hover 底 / 5 active 底 / 6 弱边框（border.subtle、border.disabled）/ 7 控件边框 / 8 强边框 / 焦点环 /
//   9 solid（neutral.default、disabled、各语义 default / 边）/ 10 solid hover / 11 弱文字（content.secondary、
//   tertiary / disabled 用 color-mix 派生差异、各语义文字）/ 12 强文字（content.primary）。
//
// 值只引用 `vars.color.scale.*`（模板字符串）或字面量例外（遮罩 `rgba(0,0,0,.48)`、`color-mix(...)`、`white`），
// 不写裸 hex；light / dark 只在色阶里分岔，所以本文件同一份值在深色作用域内自动跟随。
//
// 配色来源参考：关键色取自上游 `ui-theme/src/styles/design-platform.css`（记录在 `color-scale.ts` 的注释里），
// **不逐条对齐上游 token** —— 上游语义层次太多，我们用 12 步合并 / 替代。
import { vars, type ThemeVars } from "../tokens.ts";
import type { ValueShapeOf } from "./types.ts";

/** 语义颜色（单值；值引用色阶，light/dark 只在色阶里分岔）。 */
export const colorSemanticValues: ValueShapeOf<ThemeVars["color"]["semantic"]> = {
  background: {
    base: vars.color.scale.gray["1"],
    subtle: vars.color.scale.gray["2"],
    surface: vars.color.scale.gray["3"],
    raised: vars.color.scale.gray["3"],
    sunken: vars.color.scale.gray["2"],
    // 遮罩：两模式同值，允许的 alpha 字面量例外。
    overlay: "rgba(0, 0, 0, 0.48)",
    // 文本选区：品牌蓝的 40% 叠透明。
    selection: `color-mix(in srgb, ${vars.color.scale.accent["9"]} 40%, transparent)`,
    skeleton: vars.color.scale.gray["2"],
    disabled: vars.color.scale.gray["9"],
    neutral: {
      default: vars.color.scale.gray["9"],
      hover: vars.color.scale.gray["4"],
      active: vars.color.scale.gray["5"],
      subtle: vars.color.scale.gray["10"],
    },
    // 主色（黑 / 白对偶）：浅色 gray.12 = #0f1115（≈ 上游 `--dsw-alias-brand-primary` 的 neutral-bluish-1000），
    // 深色 gray.12 = #f9fafb（= 上游 neutral-bluish-50）。同一份值两侧自动跟随。
    primary: {
      default: vars.color.scale.gray["12"],
      // hover：主色向底（gray.1）混 18% —— 浅色变灰、深色变灰，方向都是「朝背景底」。
      // 近似上游 `--dsw-alias-button-primary-hover`（浅 neutral-bluish-750 #43454a / 深 neutral-bluish-100 #ebeef2：
      // 浅色两侧比例约 18~22% 得 #43454a；深色上游只混约 5%）。语义单值只能取一个比例，这里取 18%：浅色 #3a3c3f
      // 贴近上游，深色 #d0d1d2 比上游更沉一档（仍可辨的 hover 反馈）。
      hover: `color-mix(in srgb, ${vars.color.scale.gray["12"]} 82%, ${vars.color.scale.gray["1"]})`,
      // active：从 hover 回一档（向底混 10%），按下时比 hover 更靠近 default（浅色 #27292c / 深色 #e2e3e4）。
      active: `color-mix(in srgb, ${vars.color.scale.gray["12"]} 90%, ${vars.color.scale.gray["1"]})`,
    },
    accent: {
      default: vars.color.scale.accent["9"],
      hover: vars.color.scale.accent["10"],
      active: vars.color.scale.accent["9"],
      subtle: vars.color.scale.accent["2"],
    },
    danger: {
      default: vars.color.scale.red["9"],
      hover: vars.color.scale.red["10"],
      active: vars.color.scale.red["9"],
      subtle: vars.color.scale.red["2"],
    },
    warning: {
      default: vars.color.scale.amber["9"],
      subtle: vars.color.scale.amber["2"],
    },
    success: {
      default: vars.color.scale.green["9"],
      subtle: vars.color.scale.green["2"],
    },
    info: {
      default: vars.color.scale.violet["9"],
      subtle: vars.color.scale.violet["2"],
    },
  },
  content: {
    primary: vars.color.scale.gray["12"],
    secondary: vars.color.scale.gray["11"],
    // 三级 / 禁用文字：从弱文字档派生（同档降透明度），不另占色阶。
    tertiary: `color-mix(in srgb, ${vars.color.scale.gray["11"]} 72%, transparent)`,
    disabled: `color-mix(in srgb, ${vars.color.scale.gray["11"]} 45%, transparent)`,
    // 反色文字：压在深底上的白（M3 inverse 口径）。
    inverse: "white",
    link: vars.color.scale.accent["11"],
    linkHover: vars.color.scale.accent["12"],
    accent: vars.color.scale.accent["11"],
    danger: vars.color.scale.red["11"],
    warning: vars.color.scale.amber["11"],
    success: vars.color.scale.green["11"],
    info: vars.color.scale.violet["11"],
    // on-*：压在 solid 底上的前景（M3 on-* 成对）。
    // 主色上的字：浅色 gray.1 = #ffffff（≈ 上游 `--dsw-alias-label-primary-foreground` 的 neutral-bluish-00），
    // 深色 gray.1 = #151517（≈ 上游 neutral-bluish-1000）。
    onPrimary: vars.color.scale.gray["1"],
    onAccent: "white",
    onDanger: "white",
    onWarning: "white",
    onSuccess: "white",
    onInfo: "white",
  },
  border: {
    subtle: vars.color.scale.gray["6"],
    default: vars.color.scale.gray["7"],
    strong: vars.color.scale.gray["8"],
    focus: vars.color.scale.accent["8"],
    disabled: vars.color.scale.gray["6"],
    accent: vars.color.scale.accent["9"],
    danger: vars.color.scale.red["9"],
    warning: vars.color.scale.amber["9"],
    success: vars.color.scale.green["9"],
    info: vars.color.scale.violet["9"],
  },
};
