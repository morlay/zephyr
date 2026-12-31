// 主题产出：our design system 的浅 / 深两套全局主题。
//
// · 浅色：`body` 上写 `themeValuesOf("light")`（色阶取浅色一套，语义颜色与尺度域是同一份单值）；
// · 深色：`body[data-ds-dark-theme]` 上写 `themeValuesOf("dark")`（与浅色**只有色阶不同**；语义值引用 `vars.color.scale.*`，
//   在深色作用域内自动跟随）。与 `ThemePresenter` 写在同一个属性上，上游主题切换照旧；
// · 这里没有上游 `--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 的别名复写：上游复用 `*.module.css` 仍读上游自己的 token 表，
//   上游映射是「应用给上游」阶段的事（后置）。我们自写的 `*.css.ts` 读 `vars.*`（`var(--zui-*)`）。
import { createGlobalTheme } from "@vanilla-extract/css";
import { vars } from "./tokens.ts";
import { themeValuesOf } from "./values/index.ts";

/** 浅色全局主题（`body`，值 = `themeValuesOf("light")`）。 */
createGlobalTheme("body", vars, themeValuesOf("light"));

/** 深色全局主题（`body[data-ds-dark-theme]`，值 = `themeValuesOf("dark")`；与浅色只有色阶不同）。 */
createGlobalTheme("body[data-ds-dark-theme]", vars, themeValuesOf("dark"));

// 契约对象从这里转出去：`@morlay/zephyr-ui/theme` 的出口 `vars` 因此一定带着本模块的求值（主题样式随包生效）。
export { vars } from "./tokens.ts";
