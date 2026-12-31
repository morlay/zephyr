# 决定：本包样式走上游那套 CSS Modules

状态：已采纳——本包的样式表住组件旁：上游同名件复用上游 `*.module.css` + 本包差异 `X.extra.css.ts` 的 recipe（`X.extra.module.css` 只写上游选择器到 ui-sdk 落点的差异），自写件是 `X.css.ts`（[ADR 自写样式走 vanilla-extract 的主题契约](./20261230-自写样式走vanilla-extract的主题契约.md)）；token 走自有 design system 的主题契约 `vars`（`--zui-*`），复用上游表的件仍读 `--dsw-*`（见[自有 design system](../designs/20261230-自有design-system.md)与 [ADR 组件样式是 recipes 且与 ui-sdk 对应](./20261230-组件样式是recipes且与ui-sdk对应.md)）。
背景：官方 `@deepseek-ai/dsh-client-ui-primitives` 每个组件一个 `.module.css`，token 直接写 `var(--dsw-*)`。两套样式机制在同一页面上并存的话，业务借用官方类名、本包注入自己的类，两边都要各自兜一遍优先级。
另外两条现状让它可行。

- **构建链支持 `.module.css`**：编译与内联的实现在 `packages/zephyr/zephyr-dev/src/cordis-assets/styles.ts`（`cssInlinePlugins`），dev 逐文件与联邦构建两条链共用同一份，class 名与注入方式同形。
- **预编译本来就是上游客户端的形态**：client 半从来不是「源码直载就完事」。

## 决定

本包的样式走上游那套视觉来源（上游同名 `*.module.css` + 差异 `X.extra.module.css`；自写件 `X.css.ts`，token 经主题契约 `vars`），不建自建样式层。

- **自己写组件、不转出上游组件**：公共组件住 `src/components/components/`，行为走 `@ui-sdk/core`（经 `@ui-sdk/react` 绑定），视觉直接吃上游同名 `*.module.css`，本包只写差异 `<Name>.extra.module.css`；
- **不把上游的类名与打包路径当契约**：要跟上游长得一样时照抄数值与 token 引用，不改上游文件；两份 CSS 的差异写在本包的 `<Name>.extra.module.css` 里。
- **布局原语只给 `Stack` / `Row` / `Text`**（档位表在 `scales.ts`），业务插件只组合、不写样式（同时写进[如何写](./../standards/HOW_TO_WRITE.md)）。

## 考虑过的选项

1. **保留 css-in-js，只把它做得更像上游**：两套机制继续并存，类名 / 优先级冲突与重复基建都留着。
2. **业务层自己写 `.module.css`**：与「业务只组合」直接冲突——同一页面上两个消费方各写一份卡片 / 分组的几何，视觉立刻漂移。
3. **CSS Modules + 上游 re-export + 布局原语（选定）**：上游升级时本包的 `.module.css` 要跟着对；档位表要自己维护。

## 后果

- 与官方同一套技术栈：类名同源、token 走自有 design system 的主题契约（`vars` → `--zui-*`；复用上游表的件仍读 `--dsw-*`）、焦点环与控件几何一致。
- 业务插件不写 `.styles.ts`：页面只写结构与档位；视觉要改就改本包（一处生效）。
- 样式对象本身不进判据：看的是「元素带上了哪个 `data-role` / 哪个类」，布局由页面端到端看。
- dev 与构建两条链都要过一次 lightningcss（同一个 `cssInlinePlugins`）。
- 本包没有自己的 `tsdown.config.ts`：构建走仓库根 `just build`，产物是普通 ESM 库。

## 判据

1. 样式只住组件旁的样式表（`*.module.css` / 自写 `*.css.ts`）与主题契约 `vars`（`--zui-*`；复用上游表的件仍读 `--dsw-*`，过渡期重绑白名单见[本包如何写](../standards/HOW_TO_WRITE.md)）里。
2. 本包只在自己那份里写差异、不转出上游组件：`packages/zephyr/zephyr-ui/src/components/components/**/*.tsx` 对上游 `ui-primitives` 的 import 只有 `*.module.css`（`@ui-sdk/*` 是行为与渲染骨架的来源，不在这一列）。
3. 元素带出 `data-role` 与可访问属性；样式对象本身不作判据。
