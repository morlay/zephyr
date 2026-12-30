# 如何写

通用部分（接缝、分层、包出口、代码约定）在[根规范](../../../../../.agents/standards/HOW_TO_WRITE.md)；这里只写本包（client 基础面）特有的约束。

## 控件与样式

- **样式一律走上游那套 CSS Modules，本包是唯一写样式的地方**：每件组件一个 `X.module.css`（lightningcss 在构建期编译并内联，实现在 `packages/zephyr/zephyr-dev/src/cordis-assets/styles.ts`），token 直接写 `var(--dsw-*)`。**业务插件只组合、不写样式**：不定义 `.module.css`、不写 `.styles.ts`、不写 inline `style`，间距 / 内距 / 文本档位一律从本包的布局原语（`Stack` / `Row` / `Text`）与控件 props 里选。缺档位就在本包补一件或补一档。
  - 判据：同一份视觉在两个页面上长得一样；改视觉只改本包一处。取舍见 [ADR-样式走上游的 CSS Modules](../adrs/20261003-样式改用上游的CSS-Modules.md)。
  - 反例：业务包里 `.styles.ts` / `.module.css` / `style={…}`；业务给上游组件传 `contentClassName` 这类「覆盖用」的类。
- **公共 UI 组件住在本包（`src/components/`），业务包只做组合**：`Button` / `Input` / `Switch` / `SegmentedControl` / `Tag` / `Tooltip` / `Toast` / `Modal` / `Menu`（+ `MenuItemButton`）/ `Tabs`（+ `TabsPanel`）/ `ListRowButton` / `ListRow` / `ListGroup` / `EmptyState` / `StateDot` / `Fieldset` / `ChoiceGroup` / 图标（`src/components/icons/`）由 `src/index.ts` 显式转出（星号导出之间同名的项会被判成歧义、两边都不导出）。`ListRow` / `ListGroup` / `EmptyState` / `StateDot` / `Fieldset` / `ChoiceGroup` 是列表 / 分组 / 表单那一套：行为走元素自身（`ChoiceGroup` 的 `button` + `role`、`Fieldset` 的 `fieldset` + `legend`、`ListRow` 不可展开时的静态行头），结构、视觉与 `data-role` 仍归本包——业务页面要摆分组、行、空态、状态点、选项组时用它们；**独立整页（`main` 里的一页）用 `PageLayout`**（上游一级页面布局：占满 `main`、52px 页头与窗口 chrome 同行且整行 `data-window-drag`（macOS 侧栏收起 / 抽屉时让出交通灯与 `shell.leading` 控件）、标题 16/24/500、下面 960px 居中内容列（顶部 44px、两侧 `clamp(24px,4vw,48px)`、底部 48px）；给 `title` / `actions` 画固定页头，`description` 渲染在内容列顶部，给左列 `nav` 就走两栏工作区，读取 / 失败这类整屏居中的状态给 `status`（不画页头）——业务页面不自己写页面骨架，三页共用一份才统一）；局部占满用 `Stack fill`（外层只占满，滚动交给里面的 `Stack scroll`——`fill` 已带 `flex: 1 1 auto` + `min-height: 0`，在 `main` 的 flex 列里才收得住、内层才滚得动）；**表单控件自身不带纵向外边距**：题头 → 控件的间距只由 `Fieldset` 的 `gap` 给（`ChoiceGroup` 的 `.group` 是 `margin: 0; padding: 0`），这样有选项的题与无选项的自由输入题才齐平（判据：`components/components/__tests__/fieldset-spacing.spec.ts`）。**度量口径**（别再挤回去，判据 `spacing-metrics.spec.ts` 钉下限）：题头里 `header` 小字 → 题目 4px、题目 → 控件 12px（`Fieldset` 的 `legend` / `fieldset` gap，上游 eyebrow 5 / questionTitle→options 12）；选项行 `min-height: 40` + 纵向 8 内距（上游 `.option`），选项之间 4px（上游卡片 1px 太紧，展开区要呼吸感）；自由输入 8px 12px 内距、14px/24px 行高、最小 64px（上游 `.customBlock` / `.fieldInput`）；`ListRow` 行头 12/16、展开区 12/24/20/38（左 38 与行标题对齐）、标题 14 / 摘要 13（标题与摘要紧 2px）；`ListGroup` 分组头 8/16、小标题 12px；**题与题 / 页面块与块 24px**（`Stack gap={24}` 那一档）、页面内距 `pad="page"` 28/32（上游一级页面 24–48 量级），不自己写 `fieldset` / `button` / inline `style`。
  - **行为走 `@ui-sdk/core`（经 `@ui-sdk/react` 的 parts 绑定），视觉直接吃上游 `ui-primitives` 的同名 `*.module.css`**（`import css from "@deepseek-ai/dsh-client-ui-primitives/src/client/<Name>.module.css"`），DOM 结构与 class 键名照上游那个组件对齐；本包只写**差异**在 `<Name>.extra.module.css`（top layer 定位、`aria-checked` vs `aria-selected`、ui-sdk 默认层漏出来的属性复位）。**不抄整份样式**；真对不上（如 `Tooltip` 的定位模型不同）那一件才写本包样式并说明差在哪。要吃的上游类若在**业务包**里（如会话头的 tab 类在 `ui-conversation`、面板行类在 `ui-sidebar`），框架层不依赖业务包——那几条搬进本包 `X.module.css` 并注明出处（`Tabs.module.css` / `ListRowButton.module.css` 是先例），容器内距与业务变量归业务包。
  - **框架无关的行为函数住 `src/components/behavior/`**（node 用例）：`relativeTime`、`menuRowsOf`、`tabsViewOf` / `tabsNextValue`（tab 行的选中模型：state + attrs）；渲染层的 `data-role` 与交互在 `src/components/components/__tests__/*.spec.dom.tsx` 里断言。
  - **同一个控件被第二个页面需要时上提到本包**：业务包之间不互相 import 组件。
- **按钮只从 `Button` / `IconButton` / `SeatButton` 三件里选，业务不写裸 `<button>`**：`Button` 是有文字的（危险动作给 `tone="danger"`）；`IconButton` 只有图标、只有一种形态（对话动作行那一个：几何与色阶照上游 ui-chat 的 `.action`，见它的 `.module.css`）；`SeatButton` 是工具行里的「座位」（窄 composer 行 ≤620px 时文字先让位：图标与箭头留着，标签视觉隐藏但仍在可访问性树里）。
- **每个内容组件带一个稳定的 `data-role`**：`button` / `icon-button` / `input` / `switch` / `segmented-control` / `tag` / `tooltip` / `toast` / `modal` / `menu` / `menu-item` / `menu-anchor` / `tabs` / `tablist` / `tab` / `tab-panel` / `row-button` / `list-row` / `list-row-head` / `list-row-body` / `unread-dot` / `list-group` / `list-group-head` / `list-group-body` / `empty-state` / `state-dot` / `fieldset` / `choice-group` / `choice` / `choice-recommended` / `choice-custom` / `multiline-field` / `seat-skeleton` / `seat-load-error` / `page`（容器根，页面可经 `data-role` 覆盖保留自己的身份位）/ `page-heading` / `page-title` / `page-description` / `page-actions` / `page-scroll` / `page-content` / `page-nav` / `page-status` / `settings-page` / `settings-nav` / `settings-content` / `settings-page-error` / `settings-section-error` ——它是「这是个什么控件 / 这一格是什么」的身份，供样式、测试与自动化定位。业务自己的标记另起专名（`data-*-role`，如 `data-mode-role`、`data-section-role`），不挤进 `data-role`；组件自己的身份位（`data-item` / `data-question` / `data-value` / `data-state` / `data-selected`）由业务填值。

## 包面与 client 半

- **本包不是装配行**：出口是 `.`（公共 UI 组件、图标、布局原语与 `uiSdk`）、`./client`（与 `.` 同源）、`./contract`（UI 令牌契约面：令牌 + 插槽位置类 / 座位基类与装饰器 + 字典命名空间）、`./ui`（机制面与生成物，`provideUi` 在这里）、`./slots`（位置定义生成物：位置类与条目身份常量；给宿主半与 Node 侧读，不含 CSS / React，不进 `./ui` barrel）、`./testing`（测试面）与 `./brand-font.css`。**是不是 client 行不由出口名判**——判据是清单的 `dsh.client`（loader 给的行集合）与 `src/dsh-bundle.client.ts`，本包两者都没有。装配函数（`provideUi`）由装配层或 `@morlay/zephyr-app` 的 client 链写进 `providers`。
- **装配是清单，不是自装**：装配函数只出条目（`provide([...])`），顺序由 `inject` 拓扑与清单位置决定；`provideUi()` 要排在 UI 消费者之前。
- **client 半的运行时依赖写进 `dependencies`（React / react-dom），上游 client 包是 `peerDependencies`**：产物里它们都是裸说明符，由联邦链打成**独立产物**并按 `/_zephyr/@modules/…` 的地址外置。没有「平台基线替你提供某个包」这回事：漏声明就是解析不到。
- **照抄上游的 token 引用**：官方卡片的 hover 底色、失败文案色这类都直接引用 `var(--dsw-*)`；照抄引用、不换近义 token、也不加 fallback——官方主题哪天定义它们，这里自动跟着生效。

## 测试

- 渲染用例按**文件名后缀**选环境（`.spec.dom.ts(x)` → happy-dom，其余 → node），不写 `@vitest-environment` 文件头；收尾走 `@morlay/zephyr-ui/testing` 的 `auto: true` fixture（`rtlCleanup` / `stubRestore`），不写 `afterEach`。
- 装配替身放 `src/ui/__tests__/support/`（`stubs.ts` 的 `ConfigFormsStub` / `RemoteStub`：UI 机制不认识 client 能力，用例给满足上游 `inject` 声明的最小行）；最小装配的 absent scope 与 absent root 标准源在 `src/testing/absent-scope.ts` 与 `src/ui/root-standard-fallback.ts`。
- **不写样式断言**：断言「元素带上了哪个 `data-role` / 哪个类」，几何只在浏览器里看。

## 照抄上游组件时，props 契约也一起 deep import

- **deep import 上游组件（`.../src/client/**/*.tsx`）时，必须连它的 props 契约一起拿**：`PropsRenderSlots` /
  `RenderSlotFn` / `RenderOpts` / `PropsRuntime` / `InjectFace` 这些派生类型来自上游，不是我们自己发明的形状。
  - 反例：容器里写 `renderSlot(key, owner, { entryKey }: { entryKey: string })`——多一个必填字段、少一个可选
    字段，都**不会**编译报错（函数参数双变），但渲染器在别处按上游签名给值时，第三参会被静默丢掉，
    症状是 keyed 座位拿不到 key、正文渲染出对象，React 报 `Objects are not valid as a React child`。
- **容器组件与上游座位组件的 props 必须同形**：我们照上游某个座位组件写外壳时，外壳的 props 就按那个
  组件的 `PropsRuntime<'…'> & PropsRenderSlots<…> & InjectFace<…>` 对齐（可以只取用得到的成员，但类型形状
  照抄，不改参数个数与可选性）。
- **判据靠真渲染，不靠类型**：容器/外壳每加一个分支，补一条 `render(<X {...props} />)` 的用例（happy-dom +
  `@testing-library/react`），断言关键节点与 `renderSlot` 的调用形状；纯类型/桩函数测不出参数错位。

## 写座位组件前，先列 props 来源表

组件的每个 prop 必须能追溯到**两类来源之一**，第三类一律不准出现：

| 来源                               | 例子                                                            | 备注                 |
| ---------------------------------- | --------------------------------------------------------------- | -------------------- |
| 1 注册行 `inject` 给的             | `session` / `labels` / `syncPresentation`                       | 我们的装配行显式提供 |
| 2 渲染器／父在 `renderSlot` 时给的 | `renderSlot` / `SessionProvider` / `useStore` / `t` / `canShow` | 平台注入，不归我们造 |

反例（真发生过三次，同一个错误）：`renderSlot` 自己发明成两参或必填 `entryKey`；正文把 slot 的 opts 当内容塞进 JSX；容器要 `t`（字典）而注册行没给字典。
三者都只在**真跑**时炸（`xxx is not a function` / `Objects are not valid as a React child`），测试与类型都拦不住。

- **写之前**把表列出来（每个 prop 一行：名字 / 谁给 / 缺了会怎样），贴进 PR 或注释；
- **写完**补一条精确相等的断言：允许清单外的 key 出现就红（`__tests__/*props*.spec.dom.tsx` 的写法）；
- 需要 `expanded` 这类「只存在于 store」的状态时，放到有 `useStore` 的那一层（session 座位）用 `useEffect` 报给宿主，别塞进外壳。

## 构造期不能把 `inject` 的值存起来用

`inject(Svc)` 是**登记式**的：字段初始化时拿到的是占位符，`onInit` 之后才换成真实例。所以：

```ts
// ❌ 构造期把占位符存进了构造参数
private readonly binding = new SessionBinding(this.sessions);
// ✅ 传取实例的 thunk，调用时才解析
private readonly binding = new SessionBinding(() => this.sessions);
```

- 症状：运行期 `xxx is not a function` / `undefined is not an object`，而**类型检查与单测全绿**（单测直接 `new` 时注入的是真对象，永远复现不到）；
- 安全形态：thunk（`() => this.svc`）、箭头函数字段（`pin = (a, s) => this.resources.pin(a, s)`）、getter、或在 `onInit` 里再构造；
- 判据：**审代码时对每个「字段初始化里 `new X(this.svc)`」都问一句「这里拿到的是不是占位符」**。

## 按需加载的座位

- 组件要迟到就重写 `seatLoader()`（与 `seatComponent()` 二选一，都给装配期抛）：返回 `Promise<组件 | { default: 组件 }>`（`import()` 的自然产物），**首次渲染才被调**；骨架 / 错误态与重试 / 缓存由加载壳（`contract/_internal/slots/seat-loader.ts`）给。

## 上游升版时要跟的重写处

- **布局壳与它的 store**住 `src/ui/layout/`（`Frame` / `columns` / `stores` / `theme-presenter` / `DocumentTitle`），对齐上游 `ui-layout` 的 `AppFrame` 一族（拿不到 store 写口才有这一处，见[前端路由机制](../designs/20261222-前端路由机制.md)）；设置壳随[设置由弹窗改页面](../adrs/20261222-设置由弹窗改页面.md)落在 `src/ui/settings/`。上游升版时逐条对照这两处；验证判据是**外观回归（人工）**，见[如何验证](./HOW_TO_VERIFY.md)的「外观回归」一条。
