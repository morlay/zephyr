# 如何写

通用部分（接缝、分层、包出口、代码约定）在[根规范](../../../../../.agents/standards/HOW_TO_WRITE.md)；这里只写本包（client 基础面）特有的约束。

## 控件与样式

- **样式只住本包，本包是唯一写样式的地方**：视觉来源与 token / recipe 规范见下节「样式（tokens 与 recipes）」；**业务插件只组合、不写样式**：不定义 `.module.css`、不写 `.styles.ts`、不写 inline `style`，间距 / 内距 / 文本档位一律从本包的布局原语（`Stack` / `Row` / `Text`）与控件 props 里选；确需布局细节写同目录 `*.css.ts`（vanilla-extract + our vars，`vars` 取 `@morlay/zephyr-ui/theme/tokens`），判据是 `just audit` 的「业务 UI 不写样式」。缺档位就在本包补一件或补一档。
  - 判据：同一份视觉在两个页面上长得一样；改视觉只改本包一处。反例：业务包里 `.styles.ts` / `.module.css` / `style={…}`；业务给上游组件传 `contentClassName` 这类「覆盖用」的类。取舍见 [ADR 组件样式是 recipes 且与 ui-sdk 对应](../adrs/20261230-组件样式是recipes且与ui-sdk对应.md) 与 [ADR 自写样式走 vanilla-extract 的主题契约](../adrs/20261230-自写样式走vanilla-extract的主题契约.md)（[旧的「样式走上游的 CSS Modules」](../adrs/20261003-样式改用上游的CSS-Modules.md)已 superseded）。
- **公共 UI 组件住在本包（`src/components/`），业务包只做组合**：控件 / 列表 / 分组 / 表单 / 图标（`lucide-react` 具名导入，打包链的 `icon-inline` 插件按需内联——产物无 lucide 模块；新增图标只需 import；调用点显式 `size` / `strokeWidth={1.5}` / `aria-hidden="true"`，判据 `icons.spec.ts`）/ 布局原语（`Stack` / `Row` / `Text`）的清单看 barrel（`src/components/components/index.ts` 与 `src/index.ts` 的显式转出——星号导出之间同名的项会被判成歧义、两边都不导出；清单不手抄）。行为走 `@ui-sdk/core`（经 `@ui-sdk/react` 的 parts 绑定）或元素自身（`ChoiceGroup` 的 `button` + `role`、`Fieldset` 的 `fieldset` + `legend`、`ListRow` 不可展开时的静态行头）；`Checkbox` 的 `label` 必填（可见文本 + 无障碍名），列表行里的行选择用 `hideLabel`（只露方框，`label` 换 `VisuallyHidden`——行里不该再出现一遍标题），结构、视觉与 `data-role` 仍归本包。**独立整页（`main` 里的一页）用 `PageLayout`**（页头与内容两块：页头第一行 52px 与窗口 chrome 同行且整行 `data-window-drag`（macOS 侧栏收起 / 抽屉时让出交通灯与 `shell.leading` 控件）、`subtitle` 是页头第二行（视图 tabs / 页内导航，页头底线挂在这一列底边）、960px 居中内容列；给 `nav` 走两栏工作区、给 `status` 画整屏状态——业务页面不自己写页面骨架；两档可选且缺省不变：`width="full"` 去 960 上限 + 内距收紧到 16/20、`scroll="none"` 滚动层不滚而内容列吃掉剩下的高度（滚动交给正文里那一层，如列表区））；**列表页的骨架用 `ListContainer`**（整体是一张卡片：浅灰顶区 `header` + 唯一滚动区（`status` 或列表）+ 固定底区 `footer`，与 `PageLayout` 的 `scroll="none"` 搭）：业务只给「这一块是什么」（工具行 / 状态态 / 分页），不自己拼 flex / overflow；它同层的**列表语义部件**各管一格——`SearchBar`（卡片外那一条：框里 `FilteredTags` + `Input bare`，不「框里套框」）、`FilteredTags`（生效筛选的 chips，空不画）、`SelectCheckbox`（`ListHeader` 的 `select` 槽：全选，身份位 `select-checkbox`）、`Filters`（`role="group"` + `data-role="filters"` 的一行筛选项）、`ListHeader`（`data-role="list-header-row"`，行高固定 32 所以两态切换不跳：左 `select` + `leading`、右 `filters` + `actions`——会话页选中时筛选器让位给批量动作，统计页左边维度分段控件、右边筛选；`children` 另起一行）、`ListContent`（`data-role="list-content"`：卡片里行紧贴的内容区）；局部占满用 `Stack fill`（只占满，滚动交给里面的 `Stack scroll`）；**表单控件自身不带纵向外边距**：题头 → 控件的间距只由 `Fieldset` 的 `gap` 给（`ChoiceGroup` 的 `.group` 是 `margin: 0; padding: 0`），有选项的题与无选项的自由输入题才齐平（判据 `fieldset-spacing`）。**度量口径**（题头小字 → 题目 4px、题目 → 控件 12px、选项行 40 起高、自由输入 8 12 内距、列表行与分组头、块间距 24、页面内距 28/32）由读样式源的 `spacing-metrics` 判据钉住——要改档位先改判据，不自己写 `fieldset` / `button` / inline `style`。
  - **不加载 ui-sdk 的默认样式层**（`@ui-sdk/core/web.css` 与 `layer.css`）：那是另一套设计语言（`--ui-*` / oklch / radius 0 / 4px 网格 / 13px），与上游主题表的 `--dsw-*` / 我们的 `--zui-*` 并存会互相打架。取舍与后果见 [ADR 不加载 ui-sdk 默认样式层](../adrs/20261230-不加载ui-sdk默认样式层.md)。
  - **视觉来源：上游同名件的表已全部重写进本包 `X.css.ts`，不抄 token**：`style-map.ts` 的 20 张表（15 张 `ui-primitives` 表 + 5 张业务包表）落点只有两种——`kind: "rewritten"`（整表重写进本包 `X.css.ts`；判据校验落点文件存在、且消费方 TSX 不再 import 上游表）与 `kind: "na"`（不适用 + 写清为什么）；`own` 分支保留给判据口径、无条目。组件 TSX 不 import 上游 `*.module.css`、不写 `--dsw-*`。上游无同名件的件列进 `NO_UPSTREAM_TABLE`（写明为什么没有、参照谁）；上游表里的数值只是参照，落点按[自有 design system](../designs/20261230-自有design-system.md) 的视觉替代表与 our 刻度取整（圆角走 `vars.radius.*` 或 999px 胶囊配 `corner-shape: round`）。选择器名单由抽取器从上游 css 现抽、不手写，覆盖判据两侧互相校验：漏归类 / 过期条目 / 落点文件不存在 / `na` 没写理由都红。上游那几张表里要搬的类若在**业务包**（如会话头 tab 在 `ui-conversation`、面板行在 `ui-sidebar`），框架层不依赖业务包——那几条搬进本包 `.css.ts` 并注明出处（`Tabs.css.ts` / `ListRowButton.css.ts` 是先例），容器内距与业务变量归业务包。组件里引用的每个样式键必须在它自己的样式表里（拼错 = 视觉静默丢失，判据抓这一条）；不写颜色字面量（颜色一律走主题契约）。
  - **焦点环**：`focus.css` 只给线宽 / 颜色 token 与 `outline-color`，`solid` 与偏移归组件——自写 `.css.ts` 用 `vars.focusRing.width` / `vars.focusRing.color` 写完整环并给 `outline-offset`；依赖主题 `focus.css` 的件在 `style-map` 里标不适用并写明（`na`）。抬特异性靠 `[data-slot]` 锚点或 `globalStyle`，不依赖注入顺序。
  - **框架无关的行为函数住 `src/components/behavior/`**（node 用例）：`relativeTime`、`menuRowsOf`、`tabsViewOf` / `tabsNextValue`（tab 行的选中模型：state + attrs）；**同一个控件被第二个页面需要时上提到本包**（业务包之间不互相 import 组件）；渲染层的 `data-role` 与交互在 `src/components/components/__tests__/*.spec.dom.tsx` 里断言。
- **按钮只从 `Button` / `IconButton` / `SeatButton` 三件里选，业务不写裸 `<button>`**：`Button` 是有文字的（危险动作给 `tone="danger"`）；`IconButton` 只有图标、只有一种形态（会话动作行那一个：几何与色阶照上游 ui-chat 的 `.action`，落点见 `IconButton.css.ts`）；`SeatButton` 是工具行里的「座位」（窄 composer 行 ≤620px 时文字先让位：图标与箭头留着，标签视觉隐藏但仍在可访问性树里）。
- **组件与 `data-role` 清单都不手抄**：组件的权威源是 barrel（`src/components/components/index.ts`）；`data-role` 由组件自身带出，陈列的组件目录由预览 app 从 barrel 与 `__examples__` 聚合。`data-role` 是「这是个什么控件 / 这一格是什么」的身份，供样式、测试与自动化定位；业务自己的标记另起专名（`data-*-role`，如 `data-mode-role`、`data-section-role`），不挤进 `data-role`；组件自己的身份位（`data-item` / `data-question` / `data-value` / `data-state` / `data-selected`）由业务填值。
- **能自动生成的一定要自动生成**：组件目录由预览 app 从 barrel 与 `__examples__` 聚合、token 目录走自有 design system 的 `THEME_TOKENS`（从契约树派生，不手写名单）——手抄的清单会在新增组件或改 token 时静默漂移。主题的契约树与浅 / 深值**手写**在 `src/theme/`（design system 是设计，不是生成物，见[自有 design system](../designs/20261230-自有design-system.md)）。
- **示例就近组件旁的 `__examples__/`**（`src/components/components/__examples__/<Name>.tsx`、`src/components/layouts/__examples__/<Name>.tsx`）：命名导出 `example: () => ReactNode`，文件名即组件名；非生产（与 `__tests__` 同档：`files` 排 `!**/__examples__`、devkit 判据与 lint 跳过它）；跨目录引用走包名 `@morlay/zephyr-ui`，同目录内 `./shared` 可以；生产 barrel 不 import 它。新增组件不补示例会落进预览 app 目录页的「未陈列」区（`just gallery dev` 是人工外观回归的载体，见[如何验证](./HOW_TO_VERIFY.md)）。

## 样式（tokens 与 recipes）

- **token 只走 our design system**：组件面写 `vars.<path>`（`@morlay/zephyr-ui/theme/tokens` 的纯契约，编译成 `var(--zui-<path kebab>)`；`@morlay/zephyr-ui/theme` 的 `vars` 带 `theme.css.ts` 求值，会随 `.css.ts` 被编进产物、只给装配面与外部消费者）；**`src/ui/` 面写 `var(--zui-*)` 字符串**——面矩阵与面入口判据让 `src/ui` 引不到 `src/theme`，那些 `.css.ts` 不 `import vars`，名字正确性由 `theme/__tests__/tokens.spec.ts` 的「本包 `.css.ts` 的每个 `--zui-*` 都在契约内、且无 `--dsw-*`」兜底。**主题样式注册一次在 UI 面出口**（`src/ui/index.ts` 的副作用 `import "../theme/theme.css.ts"`）：`provideUi()` / `provideClientChain()` 装的应用都引 `@morlay/zephyr-ui/ui`，因此都带上；`ui/provide.ts` 不自己引（`src/ui` 跨面引 `src/theme` 会被面矩阵 / 面入口判据拦）；不在别处新增注册点（判据：`src/ui/__tests__/theme-registration.spec.ts`）；不走 `provideUi()` 的手写装配要自己 `import "@morlay/zephyr-ui/theme"` 一次。组件样式只读语义颜色（`vars.color.semantic.*` / 对应的 `var(--zui-color-semantic-*)`），不读 `color.scale`（色阶只给语义层引用）；圆角 `vars.radius.*`（胶囊 999px 配 `corner-shape: round`）。
- **组件 `X.css.ts` 是 recipe / `slotsRecipe`**（取舍见 [ADR 组件样式是 recipes 且与 ui-sdk 对应](../adrs/20261230-组件样式是recipes且与ui-sdk对应.md)）：单 slot 用 `recipe`，多 part 用 `@morlay/zephyr-ui/styles` 的 `slotsRecipe`；variants 两层——设计变体（我们的 props 词表 `size` / `variant` / `tone` / `intent`）+ ui-sdk state 字段（`disabled` / `pending` / `orientation` / `invalid` …，boolean 写 `"true"` / `"false"`）；slots 名取 ui-sdk 的 slot 名；TSX 用 `className={(state) => xRecipe(state)}`（多 slot 取 `fieldRecipe(state).label`），不自己拼状态选择器。
- **不是组件的样式不 recipe**：布局 / 页面 / 示例用 `style()` 常量，排版组合用 `textStyle`（八个 role 类名）；不做 patterns / conditions DSL / `globalCss`。**颜色与尺度映射**（上游数值 → our 刻度）：背景 → `background.*`、文字 / 图标 → `content.*`、边框 / 分隔线 → `border.*`；**主色 vs business 蓝**：主操作 / 选中 / 当前 / 指示器走 `background.primary.*` + `content.onPrimary`（黑 / 白对偶），focus 环 / 输入框 focus 边框 / 链接 / business 信息高亮留在 `accent`（蓝）——查上游原样式用 `brand-primary` / `button-primary`（→ primary）还是 `state-business` / `link`（→ accent），`brand-primary-new-color` 值是蓝、归 accent；间距按 4px 基准落 `space.*`（逐级取整：6→8、10→12、22→24）；字号 / 行高 / 字重 → `typography.*`；圆角 → `radius.*`（上游 10 → 9 等）；阴影 / 动效 / 焦点环 / 禁用透明度 / 层级 → `shadow.*` / `motion.*` / `focusRing.*` / `opacity.disabled` / `zIndex.*`；上游组件级 token 就近替代、不做逐条 parity，透明叠色用 `color-mix`。**允许裸值**：`0`、`1px` / `0.5px` 线宽、百分比、`auto`、`transparent`、`currentColor`、`calc(...)`、`inherit`、布局尺寸、`transform`、断点、`corner-shape`；其余（颜色 / 间距 / 字号 / 行高 / 字重 / 圆角 / 阴影 / 透明度 / 动效）落 `vars.*` 或 `var(--zui-*)`。**禁止**：引用 `color.scale`、写裸颜色 / 裸间距 / 裸字号字面量（判据读样式源抓，含预览 app 自己的表）。
- **状态与选择器**：状态一律走 ui-sdk part state 的 variants（见 recipe 那条）；`selectors` 里的 `:hover` 带 `@media (hover: hover)` + `:not(:disabled):not([aria-disabled='true'])` 挡板；**VE 的 `selectors` 只能 target `&` 自身**——后代 / 祖先选择器（含 `& > svg`）一律 `globalStyle`（锚点用 style 常量类名或 ui-sdk 的 `data-slot`）；非 csstype 属性（`-webkit-app-region`）与跨文件契约变量（`--dsh-*`）用 `vars: { … }` 写（`Frame.css.ts` / `PageLayout.css.ts` 是先例）。
- **共享样式，不各写一份**：浮层材质只有 `surface.css.ts`（`surfaceRecipe` 设计变体 `size: md | compact` + `surfaceMaterialStyle`；`backdropFilter` 只在这里）；列表行档在 `Menu.css.ts`（`menuItemRecipe` / `menuListStyle` / `menuCheckStyle` / `menuLabelStyle`，Menubar / Select / Combobox / Autocomplete / Command / Listbox / TriggerMenu / Tree 复用）；可选中胶囊在 `pill.css.ts`（Toggle / ToggleGroup）；`ToggleGroup.css.ts` 只写组的排版。
- **上游表已全部重写、`--dsw-*` 清零**：视觉写在本包 `X.css.ts`（见上条「视觉来源」）；`--dsw-*` 零出现（判据白名单为空，注释不算）；字面量 `var(--*)` 只许 `--zui-*` 或登记的运行时变量（业务包 / ui-sdk 内联写的，逐名登记且必须真被用到，防过期）。

## 包面与 client 半

- **本包不是装配行**：出口是 `.`（公共 UI 组件、图标、布局原语与 `uiSdk`）、`./client`（与 `.` 同源）、`./contract`（UI 令牌契约面：令牌 + 插槽位置类 / 座位基类与装饰器 + 字典命名空间）、`./ui`（机制面与生成物，`provideUi` 在这里；**引一次即注册主题样式**——`src/ui/index.ts` 的副作用 import 是 `theme/theme.css.ts` 的唯一注册点）、`./slots`（位置定义生成物：位置类与条目身份常量；给宿主半与 Node 侧读，不含 CSS / React，不进 `./ui` barrel）、`./testing`（测试面）、`./theme`（主题契约：`vars`、`theme.css.ts` 的浅 / 深全局主题、排版 role `textStyle`、token 目录 `THEME_TOKENS` 与默认值查询口 `tokenDefaultOf`，见[自有 design system](../designs/20261230-自有design-system.md)）、`./styles`（样式出口：`slotsRecipe` / `createSlotsRecipe`，`addRecipe` 序列化的导入目标）。**品牌字体不在本包出口**：`@morlay/zephyr-app/ui/base.css` 引上游 `@deepseek-ai/dsh-client-ui-theme/brand-font.css`（挂载面自己带）。**是不是 client 行不由出口名判**——判据是清单的 `dsh.client`（loader 给的行集合）与 `src/dsh-bundle.client.ts`，本包两者都没有。装配函数（`provideUi`）由装配层或 `@morlay/zephyr-app` 的 client 链写进 `providers`。
- **装配是清单，不是自装**：装配函数只出条目（`provide([...])`），顺序由 `inject` 拓扑与清单位置决定；`provideUi()` 要排在 UI 消费者之前。
- **client 半的运行时依赖写进 `dependencies`（React / react-dom），上游 client 包是 `peerDependencies`**：产物里它们都是裸说明符，由联邦链打成**独立产物**并按 `/_zephyr/@modules/…` 的地址外置。没有「平台基线替你提供某个包」这回事：漏声明就是解析不到。

## 测试

- 渲染用例按**文件名后缀**选环境（`.spec.dom.ts(x)` → happy-dom，其余 → node），不写 `@vitest-environment` 文件头；收尾走 `@morlay/zephyr-ui/testing` 的 `auto: true` fixture（`rtlCleanup` / `stubRestore`），不写 `afterEach`。
- 装配替身放 `src/ui/__tests__/support/`（`stubs.ts` 的 `ConfigFormsStub` / `RemoteStub`：UI 机制不认识 client 能力，用例给满足上游 `inject` 声明的最小行）；最小装配的 absent scope 与 absent root 标准源在 `src/testing/absent-scope.ts` 与 `src/ui/root-standard-fallback.ts`。
- **不写样式断言**：断言「元素带上了哪个 `data-role` / 哪个类」，几何只在浏览器里看；样式判据是读样式源（node 用例：`style-adaptation` 的覆盖判据与 `spacing-metrics` / `fieldset-spacing` 的度量下限，全部读 `*.css.ts`）。

## 照抄上游组件时，props 契约也一起 deep import

- **deep import 上游组件（`.../src/client/**/*.tsx`）时，必须连它的 props 契约一起拿**：`PropsRenderSlots` / `RenderSlotFn` / `RenderOpts` / `PropsRuntime` / `InjectFace` 这些派生类型来自上游，不是我们自己发明的形状（反例：容器里写 `renderSlot(key, owner, { entryKey }: { entryKey: string })`——多一个必填字段、少一个可选字段都不会编译报错（函数参数双变），但渲染器在别处按上游签名给值时第三参会被静默丢掉：keyed 座位拿不到 key、正文渲染出对象）。
- **容器组件与上游座位组件的 props 必须同形**：照上游某个座位组件写外壳时，外壳 props 按那个组件的 `PropsRuntime<'…'> & PropsRenderSlots<…> & InjectFace<…>` 对齐（可只取用得到的成员，但类型形状照抄、不改参数个数与可选性）。
- **判据靠真渲染，不靠类型**：容器 / 外壳每加一个分支，补一条 `render(<X {...props} />)` 的用例（happy-dom + `@testing-library/react`），断言关键节点与 `renderSlot` 的调用形状；纯类型 / 桩函数测不出参数错位。

## 写座位组件前，先列 props 来源表

组件的每个 prop 必须能追溯到**两类来源之一**，第三类一律不准出现：

| 来源                               | 例子                                                            | 备注                 |
| ---------------------------------- | --------------------------------------------------------------- | -------------------- |
| 1 注册行 `inject` 给的             | `session` / `labels` / `syncPresentation`                       | 我们的装配行显式提供 |
| 2 渲染器／父在 `renderSlot` 时给的 | `renderSlot` / `SessionProvider` / `useStore` / `t` / `canShow` | 平台注入，不归我们造 |

反例（真发生过三次，同一个错误）：`renderSlot` 自己发明成两参或必填 `entryKey`；正文把 slot 的 opts 当内容塞进 JSX；容器要 `t`（字典）而注册行没给字典——三者都只在**真跑**时炸（`xxx is not a function` / `Objects are not valid as a React child`），测试与类型都拦不住。

- **写之前**把表列出来（每个 prop 一行：名字 / 谁给 / 缺了会怎样），贴进 PR 或注释；
- **写完**补一条精确相等的断言：允许清单外的 key 出现就红（`__tests__/*props*.spec.dom.tsx` 的写法）；
- 需要 `expanded` 这类「只存在于 store」的状态时，放到有 `useStore` 的那一层（session 座位）用 `useEffect` 报给宿主，别塞进外壳。

## 构造期不能把 `inject` 的值存起来用

`inject(Svc)` 是**登记式**的：字段初始化时拿到的是占位符，`onInit` 之后才换成真实例。所以：

```ts
// ❌ private readonly binding = new SessionBinding(this.sessions);  // 构造期存占位符
// ✅ private readonly binding = new SessionBinding(() => this.sessions);  // thunk：调用时解析
```

- 症状：运行期 `xxx is not a function` / `undefined is not an object`，而**类型检查与单测全绿**（单测直接 `new` 时注入的是真对象，永远复现不到）；
- 安全形态：thunk（`() => this.svc`）、箭头函数字段（`pin = (a, s) => this.resources.pin(a, s)`）、getter、或在 `onInit` 里再构造；
- 判据：**审代码时对每个「字段初始化里 `new X(this.svc)`」都问一句「这里拿到的是不是占位符」**。

## 按需加载的座位

- 组件要迟到就重写 `seatLoader()`（与 `seatComponent()` 二选一，都给装配期抛）：返回 `Promise<组件 | { default: 组件 }>`（`import()` 的自然产物），**首次渲染才被调**；骨架 / 错误态与重试 / 缓存由加载壳（`contract/_internal/slots/seat-loader.ts`）给。

## 上游升版时要跟的重写处

- **布局壳与它的 store**住 `src/ui/layout/`（`Frame` / `columns` / `stores` / `theme-presenter` / `DocumentTitle`），对齐上游 `ui-layout` 的 `AppFrame` 一族（拿不到 store 写口才有这一处，见[前端路由机制](../designs/20261222-前端路由机制.md)）；设置壳随[设置由弹窗改页面](../adrs/20261222-设置由弹窗改页面.md)落在 `src/ui/settings/`。上游升版时逐条对照这两处；验证判据是**外观回归（人工）**，见[如何验证](./HOW_TO_VERIFY.md)的「外观回归」一条。
