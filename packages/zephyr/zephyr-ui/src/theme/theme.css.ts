// 主题产出：浅 / 深两套全局主题（vanilla-extract 把默认值真的写进 CSS，不只是声明引用）。
//
// · 浅色：`body`（与上游 8 张表的浅色块同选择器、同值）；
// · 深色：`body[data-ds-dark-theme]`（与 `ThemePresenter` 写在同一个属性上，上游主题切换照旧）；
// · 值来自 `theme-values.generated.ts` 的 `THEME_VALUES`：引用契约 token 的默认值在生成物里就是
//   `${vars.<语义 path>}`（类型安全），这里直接喂给 `createGlobalTheme`；
// · 上游 8 张表仍加载（`focus.css` / `scrollbar.css` / `corner-shape.css` 等非 token 规则必需），
//   token 块与主题值同名同值；theming 的 `overrideTokens`（body 内联 style）优先级最高；
// · 三组「运行期写入」的变量，主题规则不能把运行期的值盖掉：
//   1. `--dsh-hairline-width`：上游 `installThemeStyles` 按 DPR 把它**内联写在 `<html>`（documentElement）**上
//      （DPR=1 → `1px`）。`body` 上的同名声明优先于继承，会把 html 的 DPR 值遮蔽掉，所以值树里这个 leaf 是
//      `inherit`：body 取祖先（html inline）的计算值，主题不决定它；祖先没设时继承到的仍是「无值」，上游
//      `var(--dsh-hairline-width, 0.5px)` 的 fallback 照旧兜底。`createGlobalTheme` 不能跳过 leaf
//      （合同校验缺键抛错、`null` 会被 String 成 "null"、空串同样遮蔽继承），`inherit` 是 CSS-wide keyword。
//   2. 6 个字号与用户字体表（`--dsh-{content,code,terminal}-font-size`、`--dsh-font-family-{text,code,terminal}`）：
//      `ThemePresenter` 写在 `body` 的 **inline style**，inline 优先于规则 → 不会被 body 规则遮蔽；主题仍留
//      上游默认（没有 presenter 时值，也是值树里 `--dsh-content-font-size-secondary` / `--dsw-font-markdown-*`
//      的依赖），见 render.ts 的 THEME_RUNTIME_DEFAULTS。
//   3. 9 个只在 darwin 平台块声明的（`design.color.specific.sidebar.*`）：主题写 `initial`（无值）；上游 darwin
//      块 `html[data-platform='darwin'] body` 的 specificity（0,1,2）高于我们的 `body`（0,0,1）与
//      `body[data-ds-dark-theme]`（0,1,1），照旧覆盖。
import { createGlobalTheme } from "@vanilla-extract/css";
import { THEME_VALUES } from "./theme-values.generated.ts";
import { vars } from "./tokens.ts";

/** 浅色全局主题（`body`，值 = 生成物的浅色值树）。 */
createGlobalTheme("body", vars, THEME_VALUES.light);

/** 深色全局主题（`body[data-ds-dark-theme]`，值 = 生成物的深色值树；与浅色树逐 path 同构）。 */
createGlobalTheme("body[data-ds-dark-theme]", vars, THEME_VALUES.dark);

// 契约对象从这里转出去：`@morlay/zephyr-ui/theme` 的出口 `vars` 因此一定带着本模块的求值（主题样式随包生效）。
export { vars } from "./tokens.ts";
