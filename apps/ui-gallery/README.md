# ui-gallery

`@morlay/zephyr-ui` 的最小预览 app：陈列全部组件与布局原语，右侧是主题工具（主题偏好、字号 / 字体、token 覆盖层）。
页面本体住 `@morlay/zephyr-ui/gallery`，本目录只有工作区配置与两份清单。

## 安装

在仓库根跑：`mise install` 装工具链，`just dep` 装依赖。

## 快速上手

```sh
just gallery dev      # 开发形态：装配、HMR、端口与退出码都归 zephyr CLI
```

其余命令：`just gallery build`（打一份可分发应用）、`just gallery preview`（只吃已有产物）。

页面按分组陈列（分组清单在 `packages/zephyr/zephyr-ui/src/gallery/GalleryPage.tsx` 的 `GALLERY_GROUPS`），每件组件一格状态矩阵：
hover / focus-visible 直接悬停或 Tab 聚焦，交互件可点。顶部工具条与右侧 theming 侧边栏：

- **主题偏好**：分段控件走 `ThemeClient.setTheme`；亮暗由布局行投影到 `body[data-ds-dark-theme]` 与 `html[color-scheme]`。
- **平台档**：开关模拟 macOS（`html[data-platform='darwin']`），切走即去掉属性。
- **字号 / 字体**：按角色（`text` / `code` / `terminal`）写 `setFontSize` / `setFontFamily`，字体空串恢复内置栈。
- **token 覆盖层**：目录来自 `exportInspectTokens`，默认值来自生成物；需成对的 token 要填齐 light / dark 才进覆盖层，「重置覆盖层」撤掉自己那层。

## 装配清单

- **宿主半**（`src/zephyr.provide.ts`）：`provideAppEnv(configure(AppEnvDefault, …))` + `provideFrameworkHost()`；不装业务域，所以没有会话 / 设置 / 模型端点。
- **浏览器半**（`src/client/client.provide.ts`）四项：
  1. `ConfigFormsInMemory`——主题 / 字典行的 `inject` 名单里有 `configForms`；真实现归业务包，这里给框架层自带的不可写替身。
  2. `provideClientChain()`——框架链（含 `provideUi()` 全量：slots / 渲染器 / 布局行 / 主题行 / 字典 / 快捷键）；主题 8 张样式表随主题行被求值带进来，不用手引。
  3. `RootStandardFallback`——布局壳读 root 标准 props，本 app 没有会话域，用它的空投影。
  4. `GalleryPageSeat`——陈列页坐 `main` 的默认格（`conversation`），主题服务由它注入后传给页面。

清单里没有 `session` scope 行：不装会话域也能真渲染，靠机制层兜底（`provideUi()` 装的渲染器在 `host.scope` 缺 adapter 时返回空投影，见[无会话 scope 兜底的取舍](../../packages/zephyr/zephyr-ui/.agents/adrs/20261230-无会话scope的兜底收在渲染器安装处.md)）。

## 生成物

陈列页用的 token 默认值不是手抄的：`packages/zephyr/zephyr-ui/src/gallery/tokens/design-platform-defaults.generated.ts` 由上游 `design-platform.css` 解析生成。上游主题改了以后在仓库根重跑：

```sh
pnpm exec node packages/zephyr/zephyr-ui/src/gallery/tokens/generate-defaults.ts
```

组件清单不落文件：页面直接从组件 barrel 收集，新增组件后在 `packages/zephyr/zephyr-ui/src/gallery/sections/` 补一份 demo 即可（不补会显示在「未陈列」区）。

## 兼容性与要求

1. 需要仓库锁定的 Node 与 pnpm（[版本与工具链](../../mise.toml)）。
2. 已知边界：宿主不装业务域，所以不跑业务端点——没有会话、设置、模型数据；业务页面的外观回归走 `just custom dev`。
3. `ConfigFormsInMemory` 的写返回 false：主题 / 字体的本地状态照常生效并投影，但刷新后回默认。

## 链接

- 陈列页与主题工具的设计：[组件陈列与主题预览](../../packages/zephyr/zephyr-ui/.agents/designs/20261230-组件陈列与主题预览.md)。
- 维护者看[装配层规则](../AGENTS.md)：目录与分层、清单与部署值、怎么验证。
- 许可：[MIT](../../LICENSE)。
