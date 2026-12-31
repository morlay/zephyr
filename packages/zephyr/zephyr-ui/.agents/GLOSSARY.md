# zephyr-ui（UI 机制与呈现）

框架层的 UI 机制与呈现：插槽位置定义、注册与渲染、装饰器与座位，布局 / 主题 / 字典 / 快捷键 / 右键菜单 /
文件拖拽 / 响应式 / 右栏动作面的适配，官方组件的统一出口、布局原语与自有控件，以及 UI 令牌契约面。
普通库加装配函数（`provideUi`），不是装配行；不拥有任何域的座位、数据与文案。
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
UI 机制的全量装配清单：`slots` 本体（上游 `SlotRegistry` 的接管）+ 两个适配面（`SlotLedger` / `SlotScopes`）+ 渲染器安装 + 应用挂载（`UiRenderer`）+ 布局 / 主题 / 字典 / 快捷键 / 右键菜单 / 文件拖拽 / 响应式 / 右栏各机制行与字典令牌条目。要排在 UI 消费者之前；要改或去掉某一行用 feature（`configure` / `without`）。

### 页面路由

**页面路由**（page route）：
一条地址与 `main` 位置一个键的绑定，由 `@PageRoute` 标在 `main` 的座位类上；`""` 是 root（当前会话）。见[前端路由机制](./designs/20261222-前端路由机制.md)。
_避免使用_：路由条目、route

**路由表**：
页面的地址表（`path` 模式、`main` 键、`slots` 关联）：装配面不写它——每个页面座位类上的 `@PageRoute` 装配期登记，路由行从登记表建出来；`PageRouteTableRef` 是它给座位反查用的只读表口。

**旁路**：
不进路径的状态域（右栏与列表页筛选），进同一地址的 query，键按旁路名分区；切主路由时保留。

**路由状态**：
路由层持有的当前地址投影（匹配结果、参数、各旁路键域）；它是主路由与旁路状态的真源，上游内存服务（`selectPanel` / 会话选择 / 右栏）由它驱动。

**`slots` 关联**：
页面路由上声明的「该页面会渲染哪些位置（及按哪个参数取条目）」；路由层据此预取这些位置条目的 loader。

**条目的 loader**：
`SlotSeat` 的 `seatLoader()`，返回 `Promise<组件>`，与 `seatComponent()` 二选一；装配期注册加载壳，首次渲染时加载（失败错误态与重试）。

**`provideRouter(...features)`**：
路由行的装配入口（**不收地址表**）：地址匹配、query 键域、`selectPanel` 与会话选择的驱动、按需加载编排；不在 `provideUi()` 的清单里，装配面显式装。

## 组件与控件

**布局原语**：
`Stack` / `Row` / `Text`（`src/components/layouts/`），档位常量在 `scales.ts`。业务页面只摆结构与选档，不写样式。

**公共 UI 组件**（controls）：
住在本包 `src/components/components/` 的公共组件（控件、列表 / 分组 / 表单、浮层与选择件…）；**清单以 barrel 的导出为准**（`src/components/components/index.ts`，由包根显式转出），不在这里逐件列——代表几件：`Button`、`Input`、`Switch`、`Menu`、`Tabs`、`Modal`、`Checkbox`、`Select`。图标就是 `lucide-react` 的组件（`import { Check } from "lucide-react"`，class 含 `lucide lucide-<kebab>`）：打包链的图标内联插件按用到的符号展开成同文件内的定义，产物里没有 lucide 的模块；ISC 声明在 `src/components/icons/LICENSE-lucide.txt`。行为与可访问性来自 `@ui-sdk/core`（经 `@ui-sdk/react` 绑定）或元素自身（`ListRow` 的静态行头、`ChoiceGroup` 的 `button` + `role`、`Fieldset` 的 `fieldset` + `legend`）；**视觉全部在本包 `X.css.ts`**（recipe / `slotsRecipe`，token 走主题契约 `vars`）：上游同名件的表已全部重写进来（`style-map.ts` 的落点 `rewritten`），组件 TSX 不再 import 上游 `*.module.css`；见 [ADR 组件样式是 recipes 且与 ui-sdk 对应](./adrs/20261230-组件样式是recipes且与ui-sdk对应.md)。取舍见 [ADR 不加载 ui-sdk 默认样式层](./adrs/20261230-不加载ui-sdk默认样式层.md)。

**data-role**：
每个内容组件带的一个稳定属性（`button` / `icon-button` / `multiline-field` …）：它是「这是个什么控件」的身份，供样式、测试与自动化定位。

**页面布局词汇**（layout vocabulary）：
说页面布局用的三层名字：**区段**（`page` / `page-heading` / `page-title` / `page-actions` / `page-subtitle` / `search-bar` / `filtered-tags` / `list-container` / `list-header` / `list-header-row` / `list-header-leading` / `select-checkbox` / `filters` / `bulk-bar` / `list-scroll` / `list-content` / `list-footer` / `tabs` / `list-group` / `list-row` / `pagination` / `page-status` …，`data-role` 是 DOM 锚点）、**属性词**（宽档 `column|full`、滚动归属 `content|none`、密度 `sm|md`、间距 `space.N`、对齐、主次、可见性）与 **TSX 骨架**（页面骨架就是组件树：`PageLayout` + 内容列 + 区段顺序，含「指令 → TSX」对照）；指令模板 `<区段> <属性>: <期望>`。全表见 [页面布局词汇](./standards/LAYOUT_VOCABULARY.md)。

**`__examples__`**：
组件旁的示例目录（`src/components/components/__examples__/` 与 `src/components/layouts/__examples__/`）：非生产（与 `__tests__` 同档，不发布），每件组件一个文件（文件名即组件名）导出 `example: () => ReactNode`，由预览 app 的 `import.meta.glob` 聚合陈列。见[组件陈列与主题预览](./designs/20261230-组件陈列与主题预览.md)。

### 主题

**自有 design system**（our design system）：
本包的主题：我们自己的 token 设计（193 个 leaf：`color.scale` 72 / `color.semantic` 58 / 尺度域 63），手写在 `src/theme/`——契约树 `tokens.ts`、值 `values/`（只有色阶分 light / dark，语义与尺度域单值）、产出 `theme.css.ts`、排版 role `textStyle` 与 token 目录 `defaults.ts`。见[自有 design system](./designs/20261230-自有design-system.md)。
_避免使用_：主题 token 表、token 生成物

**主题契约**（theme contract）：
`@morlay/zephyr-ui/theme` 的 `vars`：`createGlobalThemeContract(THEME_TOKEN_NAMES, (value) => value ?? "")`——契约树是自有 design system 的语义名字树（193 个 leaf，leaf = our 变量名 `zui-<path kebab>`）；`vars.<语义 path>` = `var(--zui-<语义 path kebab>)`。`theme.css.ts` 用 `createGlobalTheme` 把浅 / 深两套值写成 `body` 与 `body[data-ds-dark-theme]` 两套全局主题（两套只有色阶不同）。

**token 目录**（`THEME_TOKENS`）：
193 项 token 的目录（`name` / `path` / `group` / `type` / `default`），运行期从契约树与值树派生；语义颜色的默认值展开成该配色的实际色值。theming 面板按它列目录。

**主色**（primary）：
主操作 / 选中 / 当前 / 指示器的颜色：中性黑 / 白对偶（浅色黑底白字 `#0f1115` / 白、深色白底黑字 `#f9fafb` / `#151517`），M3 `primary` / `onPrimary` 口径 —— `background.primary.{default,hover,active}` 与 `content.onPrimary`，取色阶 `gray.12` 两侧与 `gray.1`。对齐上游 `--dsw-alias-brand-primary` / `button-primary-fill` / `button-primary-hover` / `label-primary-foreground`。见[自有 design system](./designs/20261230-自有design-system.md)。
_避免使用_：品牌蓝、accent（那是 business / link 蓝）

**business 蓝**（accent）：
不是主色：focus 环（`border.focus`）、输入框 focus 边框（`border.accent`）、链接（`content.link` / `linkHover`）、business / 信息高亮（`content.accent`、`background.accent.*`、`background.selection`）、蓝底上的字（`content.onAccent`）。色阶 `accent` = 上游 deepseek 蓝（`state-business-*` / `link` = deepseek-500 / 400）。上游 `brand-primary-new-color` 虽带 brand 名、值是蓝（rgb(65,118,230)），也归这一档。

**主题默认值**（`tokenDefaultOf`）：
按 our 变量名（`--zui-…`）查某配色下的默认值（`mode` 缺省 `light`；`var(--zui-…)` 递归展开到字面值，未知名字是 `undefined`）；theming 面板的默认值 / 占位符 / 重置用它。

**recipe**：
组件样式的形态：`X.css.ts` 里的 `recipe({ base, variants, compoundVariants, defaultVariants })`（`@vanilla-extract/recipes`）→ 返回类名；variants 分设计变体（我们的 props 词表 `size` / `variant` / `tone` / `intent`）与 ui-sdk state 字段两层。见 [ADR 组件样式是 recipes 且与 ui-sdk 对应](./adrs/20261230-组件样式是recipes且与ui-sdk对应.md)。
_避免使用_：组件样式表、CSS Modules（上游那套形态已不再 import，本包自有 `*.module.css` 归零）

**slotsRecipe**：
多 slot recipe（Panda `sva` 的最小等价）：`@morlay/zephyr-ui/styles` 的 `slotsRecipe({ slots, base, variants, compoundVariants, defaultVariants }) → (props?) => Record<slot, 类名>`；slot 名取 ui-sdk 的 slot 名，没样式的 slot 是空串。`createSlotsRecipe` 是编译产物的运行时入口（`addRecipe` 序列化的导入目标，出口不能改名）。

**surface**（浮层材质）：
浮层卡片的材质层，唯一一份住 `surface.css.ts`：`surfaceRecipe`（设计变体 `size: md | compact`）+ `surfaceMaterialStyle`；`backdropFilter` 只在这里（别的 `.css.ts` 写它就红）。Menu / Menubar / Select / Combobox / Autocomplete / DatePicker / Popover / HoverCard 都吃它，NavigationMenu 吃 `surfaceRecipe`（没有独立材质层元素）。

**rewritten**（整表重写）：
`style-map.ts` 的落点类型：整张上游样式表重写进本包 `.css.ts`（不再 import 上游表，token 换 our semantic）。上游 20 张表（15 张 `ui-primitives` + 5 张业务包表）的落点只有 `rewritten` 与 `na`，`own` 分支无条目；判据见 `style-adaptation.spec.ts`。

**textStyle**：
排版 role 的类名（八个：`heading1` / `heading2` / `heading3` / `title` / `body` / `label` / `caption` / `code`），不是 CSS 变量；用 `vars.typography.*` 组合 `style()`，从 `./theme` 出口转出。

**上游映射后置**：
`--dsw-*` / `--dsh-*` / `--ds-*` / `--ui-*` 到 our vars 的运行时映射 / 复写未做：上游 8 张样式表（`focus.css` / `scrollbar.css` / `corner-shape.css` 等非 token 规则）仍随主题行加载；组件视觉已全在我们自己的 `*.css.ts`（读 our semantic，`--dsw-*` 零出现）；配色只参考上游关键色、不逐条 parity。

## 出口

**`.` / `./client`**：组件面：公共 UI 组件 + 图标 + 布局原语 + `uiSdk`（`@ui-sdk/core` 的原语与行为的转出）+ `relativeTime`；两个出口同指 `src/index.ts`。

**`./contract`**：UI 令牌契约面：生成物（`*.contract.client.ts` / `*.events.ts`）、插槽位置类与座位基类及装饰器（`SlotPosition` / `SlotSeat` / `@Slot` / `@Seat` / `@FactorySeat` / `@RootStandard` / `@SlotScope`）、字典命名空间（`@LocaleNamespace`），以及手写适配面（`_internal/`：`SlotLedger` / `SlotScopes` / `SidebarRightSurfaces` / `SidebarRightTabsHandle` 与 shape 读口）。

**`./ui`**：机制面与生成物：`provideUi`、运行期注册口、位置类（`src/ui/slots/`）与字典类（`src/ui/locales/`）的生成物、各机制行与它的实现类。**引这个出口就注册了 our design system 的主题样式一次**（`src/ui/index.ts` 的副作用 `import "../theme/theme.css.ts"`）：`src/ui` 面不许跨面引 `src/theme`，所以注册点落在面出口；装 `provideUi()`（含 `provideClientChain()`）的应用自动带上。

**`./testing`**：测试入口：`test` / `describe` / `expect`（`test` 带自动收尾）与显式测试夹具 `provideAbsentScope()`（给 `session` 装空 adapter；生产装配不需要它——无会话 scope 的兜底在机制层的渲染器 host 读口，见 [ADR 无会话 scope 的兜底收在渲染器安装处](./adrs/20261230-无会话scope的兜底收在渲染器安装处.md)）。

**`./theme`**：主题契约面：`vars`（our 语义 path → `var(--zui-<path kebab>)` 的契约，类型 `ThemeVars`；从 `theme.css.ts` 转出——引入出口即求值浅 / 深两套全局主题）、排版 role `textStyle`、token 目录 `THEME_TOKENS` 与默认值查询口 `tokenDefaultOf`（类型 `ThemeToken` / `ThemeTokenDefault` / `ThemeTokenType`）。装配面不用自己引它：主题样式已在 `./ui` 出口注册一次，只有不走 `provideUi()` 的手写装配才要 `import "@morlay/zephyr-ui/theme"` 一次。见[自有 design system](./designs/20261230-自有design-system.md)与 [ADR 自写样式走 vanilla-extract 的主题契约](./adrs/20261230-自写样式走vanilla-extract的主题契约.md)。

**`./styles`**：样式出口：`slotsRecipe`（多 slot recipe）与 `createSlotsRecipe`（`addRecipe` 序列化的运行时导入目标）及类型；见 [ADR 组件样式是 recipes 且与 ui-sdk 对应](./adrs/20261230-组件样式是recipes且与ui-sdk对应.md)。

### 装配形态

**普通库加装配函数**：没有 `dsh.client`（本仓装配不经过上游 Loader）、没有 `dsh.bundle`；装配层把 `provideUi` 一族的返回值写进 `providers`。
