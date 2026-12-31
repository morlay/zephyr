# ui-gallery

`@morlay/zephyr-ui` 的预览 app：三页陈列（首页场景 showcase、组件目录、组件详情）与主题工具（右侧 theming 侧边栏：主题偏好、字号 / 字体、token 覆盖层）。陈列页、外壳、页面座位与目录聚合都在 `src/client/gallery/`；不装业务域（没有会话 / 设置 / 模型）。

## 安装

在仓库根跑：`mise install` 装工具链，`just dep` 装依赖。

## 快速上手

```sh
just gallery dev      # 开发形态：装配、HMR、端口与退出码都归 zephyr CLI
```

其余命令：`just gallery build`（打一份可分发应用）、`just gallery preview`（只吃已有产物）。 地址入口三条：

- `/`：首页——场景 showcase（多组件搭起来的几组真实场景，每个场景给相关组件入口）；单件的状态矩阵不在这里。
- `/components`：组件目录——自动收集的组件与布局原语（分类就是示例住的两个目录），点一件进详情。
- `/components/{name}`：组件详情——该组件的全部状态矩阵（地址段是组件名 kebab，如 `toggle-group`）；不认识的 name 给「未找到」与回目录入口。

顶部工具栏与右侧 theming 侧边栏：

- **主题偏好**：分段控件走 `ThemeClient.setTheme`；亮暗由布局行投影到 `body[data-ds-dark-theme]` 与 `html[color-scheme]`。
- **平台档**：开关模拟 macOS（`html[data-platform='darwin']`），切走即去掉属性。
- **字号 / 字体**：按角色（`text` / `code` / `terminal`）写 `setFontSize` / `setFontFamily`，字体空串恢复内置栈。
- **token 覆盖层**：目录来自 `@morlay/zephyr-ui/theme` 的 `THEME_TOKENS`（our design system 的 189 个 token），类型与浅 / 深默认值来自同包的 `tokenDefaultOf`（语义颜色展开成该配色的实际色值）；覆盖层写的是 our 变量名 `--zui-*`（body inline style）；需成对的 token 要填齐 light / dark 才进覆盖层，「重置覆盖层」撤掉自己那层。

## 装配清单

- **宿主半**（`src/zephyr.provide.ts`）：`provideAppEnv(configure(AppEnvDefault, …))` + `provideFrameworkHost()`；不装业务域，所以没有会话 / 设置 / 模型端点。
- **浏览器半**（`src/client/client.provide.ts`）五段，顺序即激活顺序：
  1. `ConfigFormsInMemory`——主题 / 字典行的 `inject` 名单里有 `configForms`；真实现归业务包，这里给框架层自带的不可写替身。
  2. `provideClientChain()`——框架链（含 `provideUi()` 全量：slots / 渲染器 / 布局行 / 主题行 / 字典 / 快捷键）；主题 8 张样式表随主题行被求值带进来，不用手引。
  3. `RootStandardFallback`——布局壳读 root 标准 props，本 app 没有会话域，用它的空投影。
  4. `galleryPageSeats()`——三页的页面座位（`@PageRoute` 三条：`/` 坐 `main` 的 `conversation` 格、`/components` 坐 `gallery-components` 格、`/components/{name}` 坐 `gallery-component` 格）；主题服务与路由面由座位注入后传给页面。
  5. `provideRouter()`——路由行，写在页面座位之后（从 `@PageRoute` 登记表建地址表）。

清单里没有 `session` scope 行：不装会话域也能真渲染，靠机制层兜底（`provideUi()` 装的渲染器在 `host.scope` 缺 adapter 时返回空投影，见[无会话 scope 兜底的取舍](../../packages/zephyr/zephyr-ui/.agents/adrs/20261230-无会话scope的兜底收在渲染器安装处.md)）。

## 组件示例与主题

- 组件示例住 `packages/zephyr/zephyr-ui/src/components/{components,layouts}/__examples__/<Name>.tsx`（非生产、不发布；`export const example: () => ReactNode`，文件名即组件名）。新增组件后在那里补一份示例；不补会出现在目录页的「未陈列」区。
- 组件样式是 recipes（`X.css.ts` 的 `recipe` / `slotsRecipe`，variants 对应 ui-sdk 的 state 与设计变体）；上游 `ui-primitives` 与 5 张业务包表的视觉已全部重写进 `packages/zephyr/zephyr-ui` 的 `.css.ts`（不再 import 上游 `*.module.css`）；陈列页只消费组件与示例，不另写视觉——它自己的两张样式表 `gallery.css.ts` / `theming.css.ts` 同口径（token 只走 `--zui-*`、不写 `--dsw-*` 与颜色字面量，判据 `gallery-styles.spec.ts`）。
- 组件目录不落文件：`src/client/gallery/catalog.ts` 用 `import.meta.glob` 收 barrel 与示例，`showcases/index.ts` 同样收场景。
- 主题（我们的 design system）不手抄进 app：契约树（189 个 token）与值手写在 `packages/zephyr/zephyr-ui/src/theme/`（只有色阶分浅 / 深，语义与尺度域单值），由 `theme.css.ts` 的 `createGlobalTheme` 写成 `body` 与 `body[data-ds-dark-theme]` 两套全局主题；theming 面板的 token 目录走 `@morlay/zephyr-ui/theme` 的 `THEME_TOKENS`。组件视觉已全在 `*.css.ts`（读 `--zui-*`，`--dsw-*` 清零），上游 8 张非 token 规则表仍随主题行加载；上游 `--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 的映射 / 复写是后续阶段（未做）。

## 兼容性与要求

1. 需要仓库锁定的 Node 与 pnpm（[版本与工具链](../../mise.toml)）。
2. 已知边界：宿主不装业务域，所以不跑业务端点——没有会话、设置、模型数据；业务页面的外观回归走 `just custom dev`。
3. `ConfigFormsInMemory` 的写返回 false：主题 / 字体的本地状态照常生效并投影，但刷新后回默认。

## 链接

- 陈列页与主题工具的设计：[组件陈列与主题预览](../../packages/zephyr/zephyr-ui/.agents/designs/20261230-组件陈列与主题预览.md) · [自有 design system](../../packages/zephyr/zephyr-ui/.agents/designs/20261230-自有design-system.md)。
- 维护者看[装配层规则](../AGENTS.md)：目录与分层、清单与部署值、怎么验证。
- 许可：[MIT](../../LICENSE)。
