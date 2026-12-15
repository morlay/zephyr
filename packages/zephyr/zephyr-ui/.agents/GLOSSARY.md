# zephyr-ui（UI 机制与呈现）

框架层的 UI 机制与呈现：插槽位置定义、注册与渲染、装饰器与视图，布局 / 主题 / 字典 / 快捷键 / 右键菜单 /
文件拖拽 / 响应式 / 右栏动作面的适配，官方组件的统一出口、布局原语与自有控件，以及 UI 令牌契约面。
普通库加装配函数（`provideUi` 一族），不是装配行；不拥有任何域的座位、数据与文案。
上下文边界见仓库根 [定义权地图](../../../../.agents/GLOSSARY-MAP.md)。

## 术语

### 插槽与部件

**插槽位置**（position）：
跨包的渲染位置：一个键、一个基数（`kind`）、一个数据作用域、父在渲染点上给的 owner props。注册项来自别的包，父只渲染自己声明过的子位置。
_避免使用_：slot（那是上游 `ui-slots` 的词，同一份代码里还指组件内部部件）

**owner props**：
父在渲染一个子位置时给的那一份数据（`renderSlot(child, owner)` 的第二个参数）。注册项拿不到父的私有状态，只能拿这一份与框架注入的 seats。

**部件**（part）：
`@ui-sdk/core` 的 `slots` 声明的渲染部位（`root` / `trigger` / `content` …），只在本组件内使用，不跨包注册。与插槽位置不是一回事。

**座位**（seat）：
填进一个插槽位置的实现：`extends SlotSeat<typeof 位置>` 并实现 `renderSeat`，父要渲染子位置就 `inject(子位置)`。

**作用域**（scope）：
位置收到的那套标准 seats 由装配装的适配器决定：`@SlotScope({ name })` 声明适配器，`installScope` 装上；核心不认识任何具体作用域名。

### 装配函数

**`provideUi()`**：
`slots` 本体（上游 `SlotRegistry` 的接管）+ 两个适配面（`SlotLedger` / `SlotScopes`）+ 渲染器安装 + 应用挂载（`UiRenderer`）。要排在 UI 消费者之前。

**`provideUi` 一族**：
`provideUi()` / `provideLayout()` / `provideTheme()` / `provideLocale()` / `provideShortcuts()` / `provideContextMenus()` / `provideFileDrag()` / `provideUiResponsive()` / `provideSidebarRight()`：每条一行或几行，幂等，可被 `configure` / `without` 处理。

## 组件与控件

**布局原语**：
`Stack` / `Row` / `Text`（`src/client/layout/`），档位常量在 `scales.ts`。业务页面只摆结构与选档，不写样式。

**公共 UI 组件**（controls）：
住在本包 `src/components/components/` 的公共组件：`Button`、`IconButton`、`SeatButton`、`Input`、`MultilineField`、`Switch`、`SegmentedControl`、`Tag`、`Tooltip`、`Modal`、`Menu`（+ `MenuItemButton`）、`Spinner`、`VisuallyHidden`；图标在 `src/components/icons/`（`Icon*`）。行为与可访问性来自 `@ui-sdk/core`（经 `@ui-sdk/react` 绑定），视觉直接吃上游 `ui-primitives` 的 CSS Modules、本包只写差异（`*.extra.module.css`）；不再转出上游组件。

**data-role**：
每个内容组件带的一个稳定属性（`button` / `icon-button` / `multiline-field` …）：它是「这是个什么控件」的身份，供样式、测试与自动化定位。

## 出口

**`.` / `./client`**：组件与机制（公共 UI 组件 + 图标 + 布局原语 + `uiSdk`（`@ui-sdk/core` 的原语与行为的转出）+ 插槽机制 + 装配函数 + 契约面转出）。

**`./contract`**：UI 令牌契约面：生成物（`*.contract.client.ts` / `*.events.ts`）与手写适配面（`_internal/`：`SlotLedger` / `SlotScopes` / `SidebarRightSurfaces` / `SidebarRightTabsHandle` 与 shape 读口）。

**`./slots`**：插槽位置的类型面（`SlotPosition` / `SlotSeat` / `@Slot` / `@Seat` / `@SlotScope`）。

**`./testing`**：测试入口（渲染 fixture 与最小装配的 `provideAbsentScope()`）。

### 装配形态

**普通库加装配函数**：没有 `dsh.client`（本仓装配不经过上游 Loader）、没有 `dsh.bundle`；装配层把 `provideUi` 一族的返回值写进 `providers`。
