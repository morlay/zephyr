// 「上游选择器 → ui-sdk 落点」的适配声明。
//
// **选择器名单不在这里手抄**：上游那一半由 `__tests__/support/style-source.ts` 从上游 `*.module.css` 源码现抽，
// 这份文件只声明**每条上游选择器落在哪**；判据（`__tests__/style-adaptation.spec.ts`）两侧互相校验：
//   · 抽到的每个上游选择器都必须有落点（漏归类红）；
//   · 声明的键必须抽得到（过期条目红）；
//   · `extra` / `own` 的落点必须真的在对应本包样式表里（假声明红）；
//   · `na` 必须写清为什么。
// 上游升版新增 / 改名一条状态选择器 → 覆盖判据自己变红，提醒这里补落点。

/** 一条上游选择器在本包 / ui-sdk 上的落点。 */
export type StyleLanding =
  /** ui-sdk 的 DOM 与属性与上游同形，上游那条规则直接命中。 */
  | { readonly kind: "same"; readonly why?: string }
  /** 本包的差异表（`<Name>.extra.module.css`）里有对应规则。 */
  | { readonly kind: "extra"; readonly selector: string; readonly why: string }
  /** 本包自写 / 搬入的样式表（`<Name>.module.css`）里有对应规则。 */
  | { readonly kind: "own"; readonly selector: string; readonly why: string }
  /** 本包 `.css.ts` 的 recipe 里，变体 `variants.<variant>.<value>` 有对应视觉（设计变体或 ui-sdk state 字段）。 */
  | {
      readonly kind: "recipe";
      readonly variant: string;
      readonly value: string;
      readonly why: string;
    }
  /** 整张上游表已重写进本包的一个 `.css.ts`（不再 import 上游表，token 换 our semantic）。 */
  | { readonly kind: "rewritten"; readonly file: string; readonly why: string }
  /** 不适用：本包的 DOM 不走那条路（必须写清为什么）。 */
  | { readonly kind: "na"; readonly why: string };

/** 一张上游样式表的适配声明。 */
export interface StyleTableAdaptation {
  /** 吃这张表的组件（`components/<Name>.tsx`）。 */
  readonly consumers: readonly string[];
  /** 上游样式表（仓库根相对路径）。 */
  readonly upstream: string;
  /** 本包写差异 / 搬入的表（`src/components/components/` 下的文件名：`*.module.css` 或 `*.css.ts`）；没有差异表时为 `null`。 */
  readonly own: string | null;
  /** 只抽「含这些类名」的选择器（业务包大表只抽我们搬的那几个类；不填就抽整张表的状态选择器）。 */
  readonly classes?: readonly string[];
  /** 上游选择器 → 落点。键必须是抽取器能抽到的上游选择器。 */
  readonly exceptions: Readonly<Record<string, StyleLanding>>;
}

const na = (why: string): StyleLanding => ({ kind: "na", why });
// 批 4c 之后组件目录没有自有 `*.module.css`，`own(selector)` 的落点归零（表里都是 `rewritten` / `na`）；
// `StyleLanding` 的 `own` 分支保留给判据的口径（将来若再有自写表，按同一条校验）。
/** 整表重写：上游这张表的视觉已经搬进本包 `file`（判据校验文件存在、且消费方 TSX 不再 import 上游表）。 */
const rewritten = (file: string, why: string): StyleLanding => ({ kind: "rewritten", file, why });

/** 上游 `ui-primitives` 的样式表目录（仓库根相对）。 */
const PRIMITIVES = "vendor/deepseek-harness/packages/client/ui-primitives/src/client";

/** 上游业务包里被本包搬过类的那几张表（框架层不依赖业务包，所以数值搬进本包）。 */
const BIZ_CONVERSATION =
  "vendor/deepseek-harness/packages/client/ui-conversation/src/client/skeleton/ConversationRoot.module.css";
const BIZ_QUESTIONS =
  "vendor/deepseek-harness/packages/client/ui-user-questions/src/client/QuestionComposer.module.css";
const BIZ_SEAT =
  "vendor/deepseek-harness/packages/client/ui-agent-preset/src/client/AgentPresetSeat.module.css";
const BIZ_ACTIVITY =
  "vendor/deepseek-harness/packages/client/ui-session-panel/src/client/ActivitySection.module.css";
const BIZ_SIDEBAR =
  "vendor/deepseek-harness/packages/client/ui-sidebar/src/client/SidebarRoot.module.css";

/** 没有上游同名件、因此不建适配表的组件（为什么没有 —— 视觉住本包 `*.css.ts`；本包组件目录已无自有 `*.module.css`）。 */
export const NO_UPSTREAM_TABLE: Readonly<Record<string, string>> = {
  Accordion:
    "上游没有 accordion（只有业务语义的折叠行头 DisclosureRow.module.css：leading 状态图标 hover 换成 chevron、标题 13/24 三级字色）；行头按它 + 本包 RadioGroup 的 40px 行自写，行间分隔照 Separator 的 0.5px border.default；样式在 Accordion.css.ts（slotsRecipe：slots = ui-sdk accordion 的 part 名 root / item / header / trigger / panel，disabled 变体吃 item part state）",
  Avatar:
    "上游无同名件（只有 SiteGlyph / FishLogo 这类品牌图稿）；样式在 Avatar.css.ts（slotsRecipe：slots = ui-sdk avatar 的 part 名 root / image / fallback，设计变体 size 三档 24 / 32 / 40）；圆形头像 radius.full 配 corner-shape: round、background.raised 底与二级字色",
  Collapsible:
    "上游无同名件（DisclosureRow 是会话行头，不是可折叠块）；行头与同批 Accordion 同一档（40px 起高、radius-md、hover 底，展开时 chevron 换向由 open props 落常量类），折叠体 13/20 三级字色；样式在 Collapsible.css.ts（slotsRecipe：slots = ui-sdk collapsible 的 part 名 root / trigger / panel，disabled 变体吃 part state）",
  IconButton:
    "同名件在业务包 ui-chat（.action），数值已搬进本包 IconButton.css.ts（recipe：`disabled` / `pending` 吃 ui-sdk button 的 part state；框架层不依赖业务包）",
  MultilineField:
    "上游无同名件；照 QuestionComposer 的 customBlock / fieldInput，度量见 spacing-metrics 判据；样式在 MultilineField.css.ts（静态常量 + 原生 :disabled / :focus-visible 选择器）",
  VisuallyHidden:
    "上游无同名件；视觉隐藏手法照 @ui-sdk/core/dist/layer.css，样式在 VisuallyHidden.css.ts（静态常量）",
  Fieldset:
    "上游无同名件；题头间距节奏照 QuestionComposer 的 eyebrow / questionTitle，判据 fieldset-spacing；样式在 Fieldset.css.ts（两个静态常量：外框 12px 缝、题头 4px 缝）",
  ListRow:
    "上游无同名件；样式在 ListRow.css.ts（纯 style() 常量 + 属性选择器：未读 / 选中读 data-unread / data-selected，行头按钮的可点击态是 ui-sdk button 的行为；后代规则走 globalStyle 锚常量类名）。行头度量（12/16 内距、38px 左对齐的展开区）见 spacing-metrics 判据，data-expanded 不画视觉",
  SelectCheckbox:
    "上游无同名件（是一格「全选本页」的组合，不是新控件）；纯组合本包 Checkbox（indeterminate 由它支持）+ 一层外壳身份位 data-role=select-checkbox，不画自有样式（无 .css.ts）",
  ListGroup:
    "上游无同名件；样式在 ListGroup.css.ts（五个静态常量）：卡片底座（border.subtle 描边 + radius.lg 圆角 + background.base 底、overflow hidden + flex none）与分组头（background.surface 底、8/16 内距、12/16/600 小标题、border.subtle 分隔线）",
  EmptyState:
    "上游无同名件；布局原语的阻塞提示同一档内距；样式在 EmptyState.css.ts（四个静态常量）",
  RadioGroup:
    "上游无同名件（ui-primitives 没有 radio）；样式在 RadioGroup.css.ts（两个 recipe：行 radioRecipe 吃 ui-sdk radio 的 checked / disabled、行首圆点 radioIndicatorRecipe 吃 checked；组与文字是三个 style() 常量）：选项行照同包 ChoiceGroup.css.ts（40px 起高 / 8 12 8 8 内距 / radius.md / 选中描边 border.default），行首是单选圆点（16px 圈 + 8px 内点，radius.full 配 corner-shape: round）",
  Field:
    "上游无同名件（只有设置页行用的 ConfigField.module.css）；字号与颜色档照它：标签 13/20/500 主字色、错误 12px 错误色，列内缝取我们的 space.2（8px 刻度），行的上下内距与分隔线归容器；样式在 Field.css.ts（slotsRecipe：slots = ui-sdk field 的 part 名，`invalid` 变体吃 part state）",
  Label:
    "上游无同名件；label 语义 = 主字色 + 13px/20px/500（照 ConfigField.module.css 的 .head label）；样式在 Label.css.ts（静态常量）",
  Separator:
    "上游无同名件；dsh 的线是 0.5px 的 border-l2（ConfigField 的行间分隔与 SearchField 的底边同值）→ our semantic `border.default`；样式在 Separator.css.ts（recipe，`orientation` 变体吃 ui-sdk separator 的 part state）",
  NumberInput:
    "上游无同名件；外壳与文字照上游 Input.module.css 的 .wrap / .input（32px 高、0.5px border.strong 描边、radius.md、background.surface 底、14/24），步进按钮 20×20 方按钮（radius.sm、hover 底、禁用 0.4）；样式在 NumberInput.css.ts（slotsRecipe：slots = ui-sdk number-input 的 part 名 root / group / control / increment / decrement，disabled 变体吃 part state）",
  PasswordInput:
    "上游无同名件；外壳照上游 Input.module.css 的 .wrap，尾部显示 / 隐藏按钮照 SearchField.module.css 的 .clear（24×24、radius.sm、hover 底、focus-visible 环内缩 2px）；样式在 PasswordInput.css.ts（slotsRecipe：slots = ui-sdk password-input 的 part 名 root / control / toggle，disabled 变体吃 part state）",
  Select:
    "上游无同名件（ui-primitives 没有 select）；样式在 Select.css.ts（slotsRecipe：slots = ui-sdk select 的 trigger / value / content，open / disabled / placeholder 变体吃 trigger part state）：触发按钮外壳照 Input.css.ts 的 .wrap 档（32px 高、0.5px border.strong、radius.md、background.surface 底），浮层材质复用 surface.css.ts 的 surfaceRecipe / surfaceMaterialStyle，行与行文字 / 勾复用 Menu.css.ts 的 menuItemRecipe / menuItemLabelStyle / menuCheckStyle；列表与箭头是 style() 常量；定位归 ui-sdk（popover + 内联坐标）",
  Combobox:
    "上游无同名件；样式在 Combobox.css.ts（slotsRecipe：slots = ui-sdk combobox 的 root / input / content，disabled 变体吃 input part state）：外壳照 Input.css.ts 的 .wrap，尾部展开按钮照 SearchField 的 .clear（24×24、radius.sm、hover 底），浮层材质复用 surface.css.ts 的 surfaceRecipe / surfaceMaterialStyle，行与勾复用 Menu.css.ts 的 menuItemRecipe / menuItemLabelStyle / menuCheckStyle；列表 / 空提示 / 展开按钮是 style() 常量",
  Autocomplete:
    "上游无同名件；样式在 Autocomplete.css.ts（slotsRecipe：slots = ui-sdk autocomplete 的 input / content —— 它没有 root 槽，disabled 变体吃 input part state）：外壳是 style() 常量（照 Input.css.ts 的 .wrap），展开按钮照 SearchField 的 .clear，浮层材质复用 surface.css.ts 的 surfaceRecipe / surfaceMaterialStyle，行复用 Menu.css.ts 的 menuItemRecipe 档（匹配片段在 mark 里：主色文字、不铺底，globalStyle 锚行文字的常量类名）",
  Listbox:
    "上游无同名件；样式在 Listbox.css.ts（recipe：卡片底座 4px 内距 / radius.lg / 0.5px border.default 描边 / background.surface 底，disabled 变体吃 root part state），行与勾复用 Menu.css.ts 的 menuItemRecipe / menuItemLabelStyle / menuCheckStyle（34px 行高、13/20、hover 底、禁用 0.4）",
  Command:
    "上游无同名件；卡片与行照上游 Menu.module.css 的 .list / .item / .shortcut（4px 内距、radius.lg、34px 行高、8/8 内距、13/20、11/16 快捷键档），搜索框底边分隔照 SearchField.module.css（0.5px border.default）；样式在 Command.css.ts（slotsRecipe：slots = ui-sdk command 的 part 名 root / input / list / item / empty / shortcut，highlighted / disabled / pending 变体吃 item part state），行文字复用 Menu.css.ts 的 menuItemLabelStyle",
  OtpInput:
    "上游无同名件；样式在 OtpInput.css.ts（slotsRecipe：root / group / slot，变体 disabled / focused 吃 ui-sdk otp-input 的 part state，已填档是 `&[data-filled]` 选择器）：格子照 Input 的 .wrap（0.5px border.strong 描边、radius.md、background.surface 底），空格假光标挂 ui-sdk 的 data-fake-caret（透明 input 的定位由 ui-sdk 内联样式给）",
  TokenInput:
    "上游无同名件；外壳照 Input.module.css 的 .wrap（0.5px border.strong、radius.md、background.surface 底），令牌 chip 照本包 pill.css.ts 的按下档（ghost-active 底 + border.strong 内描边），空格提示画在 ui-sdk 写的 aria-placeholder 上；样式在 TokenInput.css.ts（slotsRecipe：slots = ui-sdk token-input 的 part 名 editor / token / token-remove，empty / disabled / readOnly / selected / pending / unresolved 变体吃 part state）",
  TimeInput:
    "上游无同名件；样式在 TimeInput.css.ts（三个静态常量 + globalStyle 的后代规则）：外壳照 Input 的 .wrap（32px 高、0.5px border.strong 描边、radius.md、background.surface 底、14/24），分段等宽数字居中、段间文字三级字色，聚焦 / 禁用 / 无效挂 ui-sdk 的 data-* 属性",
  Calendar:
    "上游无同名件；样式在 Calendar.css.ts（slotsRecipe：slots = ui-sdk calendar 的 root / heading / grid / day；today / selected / outside / disabled / unavailable 变体吃 CalendarDayState 的 part state）：卡片照本包浮层卡片（8 内距、radius.lg、0.5px border.default 描边、background.surface 底），格子 32px（radius.sm、hover 底、选中主色底 + 前景字色、外月三级字色、禁用 0.4），步进按钮与星期行（th 走后代 globalStyle）是 style() 常量",
  ColorPicker:
    "上游无同名件；色域与色相滑块的底由 ui-sdk 写的渐变变量（--color-area-background / --color-slider-background，运行时内联写）铺，圆点照上游 Switch.module.css 的圆形滑块档（content.onAccent 描边 + shadow.sm），文本框照 Input.module.css 的 .wrap；样式在 ColorPicker.css.ts（slotsRecipe：slots = ui-sdk color-picker 的 part 名 root / area / area-thumb / slider / slider-thumb / input，disabled 变体吃 part state）",
  DateInput:
    "上游无同名件；样式在 DateInput.css.ts（三个静态常量 + globalStyle 的后代规则）：与同包 TimeInput.css.ts 同一档 —— 外壳照 Input 的 .wrap（32px 高、0.5px border.strong、radius.md、background.surface 底、14/24），分段等宽数字居中、段间文字三级字色（年份段更宽）",
  DatePicker:
    "上游无同名件；样式在 DatePicker.css.ts（slotsRecipe：slots = ui-sdk date-picker 的 root / input / trigger / content；disabled / invalid 变体吃 part state）：文本框外壳照 Input.css.ts 的 .wrap，日历按钮照本包 Pagination.css.ts 的 28×28 方按钮，浮层材质复用 surface.css.ts 的 surfaceRecipe / surfaceMaterialStyle，网格与格子与同批 Calendar.css.ts 同一档（格子状态读 ui-sdk 落的 data-* 属性）；定位归 ui-sdk（popover + 内联坐标）",
  ImageCropper:
    "上游无同名件（ZoomControls / ImageLightbox 是文档预览的浮层工具条，不是裁剪框）；样式在 ImageCropper.css.ts（slotsRecipe：slots = ui-sdk image-cropper 的 root / viewport / image / selection / grid / handle / zoom / rotate / flip；dragging / disabled / position 变体吃 part state）：视口 240px 高、radius.lg、background.raised 底，裁剪框前景色描边 + color-mix 的 background.base 遮罩（视口 overflow 裁掉框外那头），三分线只在 dragging 时出现，把手 10px 方块按 position 摆在边与角上",
  Meter:
    "上游无同名件；样式在 Meter.css.ts（slotsRecipe：slots = ui-sdk meter 的 part 名 root / label / value / track / indicator，标题行外壳是 style 常量）—— 与同批 Progress 同一档 4px 轨道（radius.full 配 corner-shape: round、background.raised 底）+ 主色指示条（宽度由 ui-sdk 内联样式给），标题 13/20/500、数值 13/20 三级字色等宽数字",
  Pagination:
    "上游无同名件；页码与步进按钮照本包 IconButton.css.ts 的 28×28 方按钮（radius.sm、hover 底、三级字色），当前页给主色底 + 前景字色（与上游 Button.module.css 的 primary 档同值），省略号三级字色；样式在 Pagination.css.ts（slotsRecipe：slots = ui-sdk pagination 的 part 名 root / list / item / link / previous / next / ellipsis，current / disabled 变体吃 part state）",
  Popover:
    "上游无同名件；样式在 Popover.css.ts（slotsRecipe：slots = ui-sdk popover 的 trigger / content / title / description / close；disabled / open 变体吃 trigger part state）：浮层材质复用 surface.css.ts 的 surfaceRecipe / surfaceMaterialStyle（与 Menu / Select 同一份），触发按钮外壳照 Input.css.ts 的 .wrap，卡片内距与文字档照 Modal.css.ts 的 .title / .description（12 16 内距、14/24/500 标题、13/20 描述），正文是 style() 常量；定位归 ui-sdk（popover + 内联坐标）",
  Progress:
    "上游无同名件；样式在 Progress.css.ts（slotsRecipe：slots = ui-sdk progress 的 part 名，标题行外壳是 style 常量）：4px 轨道（radius.full 配 corner-shape: round、background.raised 底）+ 主色指示条（宽度由 ui-sdk 内联样式给），不定态是 `status` 变体（吃 ui-sdk progress 的 part state，指示条换来回扫的扫光、prefers-reduced-motion 下停住），标题 13/20/500、数值 13/20 三级字色等宽数字",
  Timeline:
    "上游无同名件；圆点照上游 StateDot.module.css 的 10px 座位内 8px 圆点（20% 内缩、corner-shape: round），连接线照本包 Separator 的 0.5px border.default，文字档照本包 ListRow（标题 14/24/500、描述 13/20 三级字色、时间 12/18 三级字色等宽数字）；样式在 Timeline.css.ts（slotsRecipe：slots = ui-sdk timeline 的 part 名 root / item / marker / connector / time / title / description，status 变体吃 item part state）",
  Rating:
    "上游无同名件（主题精灵里没有 star 字形，星形用 CSS clip-path 画）；样式在 Rating.css.ts（一个静态常量 + globalStyle 的后代规则）：每颗星 20px 格子，未填充 border.default、填充与悬停预览 background.warning.default（读 ui-sdk 的 data-filled / data-partial / data-highlighted），焦点环挂在盖在星上的 radio（data-slot=rating-radio）上",
  Resizable:
    "上游无同名件；6px 把手 + 1px 分隔线（border.default），hover / 拖动 / hovering 时换主色（background.accent.default），禁用 0.4；样式在 Resizable.css.ts（slotsRecipe：slots = ui-sdk resizable 的 part 名 root / panel / handle，orientation / disabled / dragging / hovering / collapsed 变体吃 part state）；面板的 flex 与把手的 flex: none 由 ui-sdk 的内联样式给",
  Slider:
    "上游无同名件；样式在 Slider.css.ts（slotsRecipe：slots = ui-sdk slider 的 part 名 root / control / track / indicator / thumb / value，disabled 变体吃 part state）：4px 轨道（radius.full 配 corner-shape: round、background.raised 底）+ 主色指示条（位置与宽度由 ui-sdk 内联样式给）+ 16px 圆形滑块（background.surface 底 + border.strong 描边 + shadow.sm），焦点落在隐藏的原生 range 上所以环用 globalStyle 的 :has() 挂到滑块",
  AlertDialog:
    "上游无同名件（Modal.module.css 是最接近的模态：遮罩 + 卡片，但它是居中对话框、没有「等一个回答」的两个按钮）；视觉照它：遮罩 background.overlay（上游遮罩模糊值是 none，不写 backdropFilter）、卡片 background.raised + shadow.xl + radius.xl、标题 16/24/500、描述 14/24；两个回答照 Button.css.ts 的 tone=danger；卡片是 popover，居中照本包 Modal.css.ts 的 modalCardRecipe（position: fixed + inset: 0 + margin: auto）；样式在 AlertDialog.css.ts（recipe：卡片吃 dialog 的 open part state、确认按钮吃设计变体 tone；ui-sdk dialog 的 slots 只有 viewport，所以不用 slotsRecipe）",
  Carousel:
    "上游无同名件；幻灯片照本包 ListGroup 的卡片底座（0.5px border.default 描边、background.surface 底、radius.lg），翻页按钮照本包 IconButton 的 28×28 方按钮，指示点照本包 Pagination 的当前页档（主色底）；样式在 Carousel.css.ts（slotsRecipe：slots = ui-sdk carousel 的 part 名 root / viewport / content / item / previous / next / indicator，disabled / selected 变体吃 part state）；视口的 overflow / scroll-snap 与幻灯片的 flex-shrink / snap-align 由 ui-sdk 内联样式给",
  Drawer:
    "上游无同名件（Modal.module.css 是最接近的模态：遮罩 + 卡片）；视觉照它（遮罩 background.overlay、上游模糊值是 none 所以不写 backdropFilter；卡片 background.raised + shadow.xl + radius.xl、标题 16/24/500、描述 14/24），尺寸与「只在开口边圆角」按 ui-sdk 的 side；样式在 Drawer.css.ts（slotsRecipe：slots = ui-sdk drawer 的 trigger / backdrop / content / title / description / close，side 变体吃 content part state）；位置与 translate 归 ui-sdk（卡片在它的全屏视口里）",
  NavigationMenu:
    "上游无同名件；样式在 NavigationMenu.css.ts（slotsRecipe：slots = ui-sdk navigation-menu 的 root / list / item / content / viewport / link，current 变体吃 link part state）：面板材质复用 surface.css.ts 的 surfaceRecipe（viewport 自给 background.raised + shadow.xl，模糊不搬：backdropFilter 只有 surface.css.ts 一份），触发器是 style() 常量（28px、radius.sm、hover 底、data-open 铺底色、箭头的 180° 旋转走后代 globalStyle 锚常量类名），面板里的链接照 Menu.css.ts 的行档；定位归 ui-sdk（视口是 popover + 内联 left/top，宽度读它写的 --viewport-width）",
  ScrollArea:
    "上游无同名件；样式在 ScrollArea.css.ts（slotsRecipe：slots = ui-sdk scroll-area 的 part 名 root / viewport / content / scrollbar / thumb / corner，orientation / dragging 变体吃 part state）：8px 滚动条轨道照本包 Slider / Progress 的轨道档（radius.full 配 corner-shape: round），滑块用背景中性档（background.neutral.default / .subtle，上游 scrollbar-bg-l2 / -hover-l2）；根与视口的 overflow、滚动条的 position / 偏移、滑块的长度与位移都是 ui-sdk 的内联样式",
  Stepper:
    "上游无同名件；样式在 Stepper.css.ts（slotsRecipe：slots = ui-sdk stepper 的 root / list / item / trigger / indicator / separator / title / description / panel / previous / next；orientation / status / disabled 变体吃 part state）：序号圈是 24px 圆（radius.full 配 corner-shape: round：当前步主色底 + 前景字色、已完成主色描边、未到三级字色），连接线照本包 Separator 的 0.5px border.default，标题 / 说明照本包 ListRow 的 14/24/500 与 13/20 三级字色，上一步 / 下一步照 Button.css.ts 的 sm / primary 档",
  Toolbar:
    "上游无同名件；样式在 Toolbar.css.ts（slotsRecipe：slots = ui-sdk toolbar 的 part 名 root / button / separator，orientation / disabled 变体吃 part state）：按钮照上游 Button 的 .sm 档（28px 高、radius.sm、12/18、hover 底），分隔线是 border.default 的 1px 线，外框照本包输入外壳的容器档（0.5px border.strong、radius.md、background.surface 底）；禁用是 ui-sdk 落的 aria-disabled + data-disabled（不是原生 disabled）",
  Tree: "上游无同名件（JsonTree.module.css 属于业务文档块，不是可聚焦的树控件）；行照本包 Menu.css.ts 的行档（34px 起高、radius.md、13/20，hover 底），缩进靠 TreeGroup 的内距（不读 ui-sdk 的层级变量），展开箭头用 lucide 的 ChevronRight 并在展开时旋转 90°；样式在 Tree.css.ts（slotsRecipe：slots = ui-sdk tree 的 part 名 root / item / label / indicator / group，selected / current / disabled / expanded 变体吃 part state）",
  TriggerMenu:
    "上游无同名件；输入框照上游 Input.module.css 的 .wrap（0.5px border.strong、radius.md、background.surface 底、14/24），行照本包 Menu.css.ts 的行档（34px 起高、radius.md、13/20，highlighted 铺 hover 底）；样式在 TriggerMenu.css.ts（输入框的 recipe 吃 input part state 的 open + 一组 globalStyle 的 data-slot 钩子）—— 浮层由 ui-sdk 自己渲染（挂在光标上的 popover、进 body 的 top layer）、挂不上独立材质层，所以底色落 background.raised + shadow.xl、模糊不搬（backdropFilter 只有 surface.css.ts 一份）",
  Waterfall:
    "上游无同名件；样式在 Waterfall.css.ts（slotsRecipe：slots = ui-sdk waterfall 的 root / header-row / axis / row / row-header / indicator / bar；selected / expanded 变体吃行 part state）：行照本包 Tree 的行档（28px 起高、radius.sm），span 条是 4px 胶囊（radius.full 配 corner-shape: round、主色，位置与长度读 ui-sdk 内联写的 --waterfall-start / --waterfall-size），时间轴刻度照本包 Timeline 的时间行（12/18 三级字色等宽数字，位置读 --waterfall-tick，globalStyle 锚 data-slot 为 waterfall-tick 的刻度），列分隔线照本包 Separator 的 0.5px border.default；缩进读 --waterfall-level（运行时变量白名单在 style-adaptation 判据）",
};

/** 全量适配声明（判据按这张表跑）。 */
export const STYLE_TABLES: readonly StyleTableAdaptation[] = [
  {
    consumers: ["Button"],
    upstream: `${PRIMITIVES}/Button.module.css`,
    own: "Button.css.ts",
    exceptions: {
      ".button:disabled": rewritten(
        "Button.css.ts",
        "整表重写：上游只写 :disabled；ui-sdk 在 focusableWhenDisabled 下不落原生 disabled，改落 aria-disabled + data-disabled —— 禁用视觉挂在 recipe 的 `disabled: true` 变体上（pending 同一条，上游无 pending 档）",
      ),
      ".ghost:active:not(:disabled)": rewritten(
        "Button.css.ts",
        "整表重写：ghost 的按下档在 recipe 的 selectors `&:active:not(:disabled):not([aria-disabled='true'])`；禁用时被挡板挡住",
      ),
      ".ghost:hover:not(:disabled)": rewritten(
        "Button.css.ts",
        "整表重写：ghost 的悬停底色在 recipe 的 `@media (hover: hover)` selectors，挡板挡掉禁用与 aria-disabled",
      ),
      ".outline:hover:not(:disabled)": rewritten(
        "Button.css.ts",
        "整表重写：outline 的悬停底色（`background.neutral.hover`）同在 `@media (hover: hover)` 的 selectors 里",
      ),
      ".primary:hover:not(:disabled)": rewritten(
        "Button.css.ts",
        "整表重写：primary 的悬停底色换成 `background.accent.hover`；tone=danger 的填色由 compoundVariants 给（不另挂差异表）",
      ),
      ".toolbar:hover:not(:disabled)": rewritten(
        "Button.css.ts",
        "整表重写：toolbar 的底色与悬停档（`background.neutral.default` / `.subtle`）在 recipe 的 variant 里",
      ),
    },
  },
  {
    consumers: ["Input"],
    upstream: `${PRIMITIVES}/Input.module.css`,
    own: "Input.css.ts",
    exceptions: {
      ".wrap:focus-within": rewritten(
        "Input.css.ts",
        "整表重写：外壳 `inputWrapStyle` 的 `&:focus-within` 把描边换成 `border.accent`（上游 state-business-primary）",
      ),
    },
  },
  {
    consumers: ["Switch"],
    upstream: `${PRIMITIVES}/Switch.module.css`,
    own: "Switch.css.ts",
    exceptions: {
      ".switch:disabled": rewritten(
        "Switch.css.ts",
        "整表重写：`switchRecipe` 的 `disabled: true` 变体（cursor default + `opacity.disabled`，上游 0.5 统一到 our 0.4）",
      ),
      ".switch:focus-visible": rewritten(
        "Switch.css.ts",
        "整表重写：`switchRecipe` base 的 `&:focus-visible`（`outline: focusRing.width solid focusRing.color` + `focusRing.offset`）",
      ),
      ".switch[aria-checked=false] .thumb": rewritten(
        "Switch.css.ts",
        "整表重写：未选中档的滑块底色 `content.onAccent`（白，近似上游 `switch-thumb` 的浅色两档）",
      ),
      ".switch[aria-checked=true]": rewritten(
        "Switch.css.ts",
        "整表重写：`switchRecipe` 的 `checked: true` 变体（`background.primary.default` 主色黑 / 白，上游 `brand-primary`）",
      ),
      ".switch[aria-checked=true] .thumb": rewritten(
        "Switch.css.ts",
        "整表重写：`switchThumbRecipe` 的 `checked: true` 变体（`transform: translateX(16px)` + 主色上的前景 `content.onPrimary`，上游 `label-primary-foreground`）",
      ),
    },
  },
  {
    consumers: ["SegmentedControl"],
    upstream: `${PRIMITIVES}/SegmentedControl.module.css`,
    own: "SegmentedControl.css.ts",
    exceptions: {
      ".tab:disabled": rewritten(
        "SegmentedControl.css.ts",
        "整表重写：`segmentItemRecipe` 的 `disabled: true` 变体（cursor default + `opacity.disabled`）；ui-sdk 的 state 覆盖两种禁用落点（段自身落原生 disabled，组禁用只落 `aria-disabled` + `data-disabled`）",
      ),
      ".tab:focus-visible": rewritten(
        "SegmentedControl.css.ts",
        "整表重写：`segmentItemRecipe` base 的 `&:focus-visible`（`outline: focusRing.width solid focusRing.color`，偏移 -2px）",
      ),
      ".tab:hover:not(:disabled)": rewritten(
        "SegmentedControl.css.ts",
        "整表重写：悬停换主字色的档在 `segmentItemRecipe` base 的 `@media (hover: hover)` selectors，挡板 `:not(:disabled):not([aria-disabled='true'])` 连组禁用一起挡掉（上游 extra 那两条 hover 收回随之删除）",
      ),
      ".tab[aria-selected=true]": rewritten(
        "SegmentedControl.css.ts",
        "整表重写：ui-sdk 的段是 radio（`aria-checked` + `data-checked`），选中档是 recipe 的 `checked: true` 变体；指示器改读 ui-sdk 量完写的 `--segmented-control-indicator-*` 像素变量（上游那条按段数算的定位算式与 TSX 的 `--dsh-segment-*` 一并删除）",
      ),
    },
  },
  {
    consumers: ["Checkbox"],
    upstream: `${PRIMITIVES}/Checkbox.module.css`,
    own: "Checkbox.css.ts",
    exceptions: {
      ".checkbox input:checked": rewritten(
        "Checkbox.css.ts",
        "整表重写：ui-sdk 的勾选框没有可见的原生 input，方框画在指示器上 —— 选中 / 不确定态是 `checkboxIndicatorRecipe` 的 `checked` / `indeterminate` 变体（吃 ui-sdk `checkbox` 的 part state），主色填充换 `background.accent.default`",
      ),
      ".checkbox input:checked:not(:indeterminate) + .mark": rewritten(
        "Checkbox.css.ts",
        "整表重写：勾在指示器里，默认 `visibility: hidden`、由 `checked: true` 变体露出（不确定态由 `indeterminate: true` 变体再藏回去，换成 `::after` 的横线）",
      ),
      ".checkbox input:focus-visible": rewritten(
        "Checkbox.css.ts",
        "整表重写：焦点在根 button（role=checkbox）上，环写进 `checkboxRecipe` base 的 `&:focus-visible`（`outline: focusRing.width solid focusRing.color` + `focusRing.offset`）",
      ),
      ".checkbox:has(input:disabled)": rewritten(
        "Checkbox.css.ts",
        "整表重写：禁用是 `checkboxRecipe` 的 `disabled: true` 变体（cursor default + `opacity.disabled`，上游 0.5 统一到 our 0.4）",
      ),
    },
  },
  {
    consumers: ["Toggle", "ToggleGroup"],
    upstream: `${PRIMITIVES}/Pill.module.css`,
    own: "pill.css.ts",
    exceptions: {
      ".interactive:disabled": rewritten(
        "pill.css.ts",
        "整表重写：`pillRecipe` 的 `disabled: true` 变体（cursor default + `opacity.disabled`，上游 0.4 同一档）；ui-sdk 的禁用覆盖原生 disabled 与组内 `aria-disabled`（state.disabled）",
      ),
      ".interactive:focus-visible": rewritten(
        "pill.css.ts",
        "整表重写：`pillRecipe` base 的 `&:focus-visible`（`outline: focusRing.width solid focusRing.color` + `focusRing.offset`）",
      ),
      ".interactive:hover:where(:not(:disabled):not(.active))": rewritten(
        "pill.css.ts",
        "整表重写：悬停底在 `pillRecipe` base 的 `@media (hover: hover)` selectors，挡板排掉 disabled / aria-disabled / 按下（`data-pressed` / `aria-pressed`）；按下档是 recipe 的 `pressed: true` 变体（吃 ui-sdk toggle 的 part state，上游用 `.active` 类），按下态悬停不跳色",
      ),
    },
  },
  {
    consumers: ["HoverCard"],
    upstream: `${PRIMITIVES}/HoverCard.module.css`,
    own: "HoverCard.css.ts",
    exceptions: {
      ".copyable:focus-visible": rewritten(
        "HoverCard.css.ts",
        "整表重写：本包不挂 .copyable（悬停卡里没有可复制的字段）；触发按钮自己的焦点环在 `hoverCardTriggerStyle` 的 `&:focus-visible`",
      ),
      ".preview[data-closing]": rewritten(
        "HoverCard.css.ts",
        "整表重写：退场淡出是 `hoverCardRecipe` 的 `open: false` 变体（吃 ui-sdk `hover-card` 的 content part state，open 在退场期为 false）；卡片材质复用 surface.css.ts 的 `surfaceRecipe` / `surfaceMaterialStyle`",
      ),
      ":global(:where(html[data-platform=darwin])) .bridge": na(
        "本包不挂 .bridge（卡片是 popover，没有独立的桥接元素）",
      ),
      ":global(:where(html[data-platform=darwin])) .card": na(
        "卡片在 top layer 里，不在窗口拖拽区上：不抄那条 -webkit-app-region: no-drag",
      ),
    },
  },
  {
    consumers: ["FileInput"],
    upstream: `${PRIMITIVES}/DropZone.module.css`,
    own: "FileInput.css.ts",
    classes: [".card", ".label"],
    exceptions: {
      ".card": rewritten(
        "FileInput.css.ts",
        "整表重写：拖放卡是 `fileInputDropzoneRecipe` 的 base（1.5px 虚线描边换 `border.default`、`radius.lg`、`content.tertiary` 文案、半透明 `background.base` 底）；上游 `.card` 的 `backdrop-filter: blur(6px)` 不搬 —— 毛玻璃材质只有 surface.css.ts 一份",
      ),
      ".card svg": rewritten(
        "FileInput.css.ts",
        "整表重写：`fileInputDropzoneRecipe` base 的 `& svg`（20px 方盒、不参与收缩）",
      ),
      ".label": rewritten(
        "FileInput.css.ts",
        "整表重写：`fileInputLabelStyle`（13/18/500、三级字色；上游的单行截断按本包这一格改成居中折行）",
      ),
      ".zone[data-active] .card": rewritten(
        "FileInput.css.ts",
        "整表重写：拖入态是 `fileInputDropzoneRecipe` 的 `dragging: true` 变体（吃 ui-sdk `file-input` 的 dropzone part state：主色描边 + 8% 主色 tint 底 + 文案升一档）；上游按整窗投放层写 `.zone[data-active]`",
      ),
      ".zone[data-quiet]:not([data-active]) .card": na(
        "本包不挂 .zone / data-quiet：拖放区始终可见，没有投放层的隐身档",
      ),
    },
  },
  {
    consumers: ["Menu", "Menubar"],
    upstream: `${PRIMITIVES}/Menu.module.css`,
    own: "Menu.css.ts",
    exceptions: {
      ".danger:focus-visible:not(:disabled)": rewritten(
        "Menu.css.ts",
        '整表重写：破坏性行是设计变体 `tone="danger"`，它的 `&:focus-visible` 铺 `content.danger` 的 10% tint（上游 `interactive-bg-hover-danger` 无直接对应 token）；键盘高亮走 ui-sdk `menu` 的 state `highlighted`（compound：tone=danger + highlighted 同一条 tint，数据属性仍是 `data-highlighted`）',
      ),
      ".danger:hover:not(:disabled):not([aria-disabled=true])": rewritten(
        "Menu.css.ts",
        '整表重写：`tone="danger"` 的 `@media (hover: hover)` selectors 铺 danger tint（挡板排掉 :disabled 与 aria-disabled）',
      ),
      ".item:disabled": rewritten(
        "Menu.css.ts",
        "整表重写：`menuItemRecipe` 的 `disabled: true` 变体（cursor not-allowed + `opacity.disabled`，上游 0.4 同一档）；ui-sdk 的禁用同时落原生 disabled 与 aria-disabled，state.disabled 覆盖两者",
      ),
      ".item:focus-visible:not(:disabled)": rewritten(
        "Menu.css.ts",
        "整表重写：行的高亮就是焦点指示 —— `menuItemRecipe` base 的 `&:focus-visible` 铺 `background.neutral.hover` 并 `outline: none`（上游同一手法，不叠浏览器环）",
      ),
      ".item:hover:not(:disabled):not([aria-disabled=true])": rewritten(
        "Menu.css.ts",
        "整表重写：悬停底在 `menuItemRecipe` base 的 `@media (hover: hover)` selectors（挡板排掉 :disabled 与 aria-disabled）；指针经过时 ui-sdk 也把 state.highlighted 置真，`highlighted: true` 变体给同一条底",
      ),
      ".item[aria-disabled=true]": rewritten(
        "Menu.css.ts",
        "整表重写：与 `:disabled` 共用 `menuItemRecipe` 的 `disabled: true` 变体（ui-sdk 的 MenuItemState.disabled 覆盖原生 disabled 与 aria-disabled 两种落点）",
      ),
      ".list[data-context-menu] .footer:has(> .separator:first-child)": na(
        "本包不落 data-context-menu（Menu.tsx 的浮层只有 list / surface 与 data-role）",
      ),
      ".list[data-context-menu].scrollable": na("本包不落 data-context-menu"),
      ".list[data-context-menu]:not([data-menu-popup]):not(:has([role=menuitem]))": na(
        "本包不落 data-context-menu",
      ),
      ".list[data-menu-phase=dismiss]": na(
        "ui-sdk 不写 data-menu-phase（开关由 popover 的显示 / 隐藏表达），退场动画不做",
      ),
      ".list[data-menu-phase=replace]": na("ui-sdk 不写 data-menu-phase，退场动画不做"),
      ".portal[data-anchor-align=end]:not([data-anchor-side=right])": na(
        "定位走 ui-sdk 的 popover（top layer + 内联 left/top 的最终坐标），本包不挂 .portal，CSS anchor positioning 那套不生效",
      ),
      ".portal[data-anchor-side=right]": na("本包不挂 .portal（定位归 ui-sdk）"),
      ".portal[data-anchor-side=top]": na("本包不挂 .portal（定位归 ui-sdk）"),
      ".portal[data-context-menu]": na("本包不挂 .portal（定位归 ui-sdk）"),
      ".portal[data-match-anchor-width]": na("本包不挂 .portal（定位归 ui-sdk）"),
      ".submenu[data-contextual]": na("本包 Menu 没有子菜单（MenuItemButton 不开子卡）"),
      ".submenu[data-submenu-layout=page]": na("本包 Menu 没有子菜单"),
      ".submenu[data-submenu-layout=side]": na("本包 Menu 没有子菜单"),
      ".viewport > .itemWrap + [data-slot] .itemWrap:first-child > .separator:first-child": na(
        "本包不挂 .itemWrap（行是 MenuContent 的直接子元素，没有 slots 条目包装）",
      ),
      ".viewport [data-slot-item]": na("本包不挂 .viewport / data-slot-item（没有插槽条目包装）"),
      ".viewport [data-slot-item]:nth-child(n + 2 of [data-slot-item]:has( > :is(.itemWrap, [role=menuitem]):not([hidden]), > :not([hidden], [role=menu]) > :is(.itemWrap, [role=menuitem]):not([hidden]) ))":
        na("本包不挂 .viewport / data-slot-item，插槽行间的分隔线由行自己给"),
      ":global(html:not([data-input-modality=keyboard])) .shortcut": na(
        "本包行没有快捷键槽（.shortcut）",
      ),
      "[data-slot-item] > .itemWrap:first-child > .separator:first-child": na(
        "本包不挂 .itemWrap / data-slot-item",
      ),
    },
  },
  {
    consumers: ["Menu", "Menubar"],
    upstream: `${PRIMITIVES}/MenuSurface.module.css`,
    own: "surface.css.ts",
    exceptions: {
      ".backing[data-menu-phase=dismiss]": na(
        "本包不挂 .backing（darwin 的原生 vibrancy 垫底没有接）",
      ),
      ".backing[data-menu-phase=enter]": na("本包不挂 .backing"),
      ".backing[data-menu-phase=replace]": na("本包不挂 .backing"),
      ".backing[data-menu-phase]": na("本包不挂 .backing"),
      ".surface[data-menu-phase=dismiss] > *": rewritten(
        "surface.css.ts",
        "整表重写：`surfaceRecipe` / `surfaceMaterialStyle` 不挂退场动画 —— ui-sdk 不写 data-menu-phase（开关由 popover 的显示 / 隐藏表达）",
      ),
      ".surface[data-menu-phase=enter] > *": rewritten(
        "surface.css.ts",
        "整表重写：不挂进场动画（ui-sdk 不写 data-menu-phase）；卡片圆角与层叠隔离在 `surfaceRecipe`、底色 / 模糊 / 负层叠材质在 `surfaceMaterialStyle`",
      ),
      ".surface[data-menu-phase=replace] > *": rewritten(
        "surface.css.ts",
        "整表重写：不挂 replace 档动画 —— ui-sdk 不写 data-menu-phase",
      ),
      ".surface[data-menu-phase] > *": rewritten(
        "surface.css.ts",
        "整表重写：不挂 `data-menu-phase` 档动画（ui-sdk 不写该属性）；`.surface` / `.compact` / `.material` 的静态视觉在 `surface.css.ts`（卡片底色落 `background.raised`、模糊保留字面量）",
      ),
      ":global(html[data-platform=darwin]) .backing": na("本包不挂 .backing"),
    },
  },
  {
    consumers: ["Modal"],
    upstream: `${PRIMITIVES}/Modal.module.css`,
    own: "Modal.css.ts",
    exceptions: {
      ".close:hover": rewritten(
        "Modal.css.ts",
        "整表重写：关窗按钮的悬停底在 `modalCloseStyle` 的 `@media (hover: hover)` selectors（挡板排掉禁用与 aria-disabled）；遮罩与卡片的 top layer 定位也在这一份里（`modalMaskRecipe` / `modalCardRecipe` 各自吃 `open` part state 给退场淡出）",
      ),
      ".dialog:focus": rewritten(
        "Modal.css.ts",
        "整表重写：卡片是 popover（top layer），焦点陷阱的入口不叠浏览器环 —— `modalCardRecipe` base 的 `&:focus`",
      ),
    },
  },
  {
    consumers: ["Tag"],
    upstream: `${PRIMITIVES}/Tag.module.css`,
    own: "Tag.css.ts",
    exceptions: {
      ".tag[data-tone=danger]": rewritten(
        "Tag.css.ts",
        "整表重写：配色从 `[data-tone]` 选择器换成 recipe 的设计变体 `tone=danger`（TSX 仍带 data-tone 作 DOM 身份）；状态色底是 10%（warning 12%）的 our semantic tint",
      ),
      ".tag[data-tone=info]": rewritten(
        "Tag.css.ts",
        "整表重写：配色从 `[data-tone]` 选择器换成 recipe 的设计变体 `tone=info`（TSX 仍带 data-tone 作 DOM 身份）；状态色底是 10%（warning 12%）的 our semantic tint",
      ),
      ".tag[data-tone=neutral]": rewritten(
        "Tag.css.ts",
        "整表重写：配色从 `[data-tone]` 选择器换成 recipe 的设计变体 `tone=neutral`（TSX 仍带 data-tone 作 DOM 身份）；状态色底是 10%（warning 12%）的 our semantic tint",
      ),
      ".tag[data-tone=outline]": rewritten(
        "Tag.css.ts",
        "整表重写：配色从 `[data-tone]` 选择器换成 recipe 的设计变体 `tone=outline`（TSX 仍带 data-tone 作 DOM 身份）；状态色底是 10%（warning 12%）的 our semantic tint",
      ),
      ".tag[data-tone=quiet]": rewritten(
        "Tag.css.ts",
        "整表重写：配色从 `[data-tone]` 选择器换成 recipe 的设计变体 `tone=quiet`（TSX 仍带 data-tone 作 DOM 身份）；状态色底是 10%（warning 12%）的 our semantic tint",
      ),
      ".tag[data-tone=solid]": rewritten(
        "Tag.css.ts",
        "整表重写：配色从 `[data-tone]` 选择器换成 recipe 的设计变体 `tone=solid`（TSX 仍带 data-tone 作 DOM 身份）；状态色底是 10%（warning 12%）的 our semantic tint",
      ),
      ".tag[data-tone=success]": rewritten(
        "Tag.css.ts",
        "整表重写：配色从 `[data-tone]` 选择器换成 recipe 的设计变体 `tone=success`（TSX 仍带 data-tone 作 DOM 身份）；状态色底是 10%（warning 12%）的 our semantic tint",
      ),
      ".tag[data-tone=warning]": rewritten(
        "Tag.css.ts",
        "整表重写：配色从 `[data-tone]` 选择器换成 recipe 的设计变体 `tone=warning`（TSX 仍带 data-tone 作 DOM 身份）；状态色底是 10%（warning 12%）的 our semantic tint",
      ),
    },
  },
  {
    consumers: ["Toast"],
    upstream: `${PRIMITIVES}/Toast.module.css`,
    own: "Toast.css.ts",
    exceptions: {
      ".action:hover": rewritten(
        "Toast.css.ts",
        "整表重写：`toastActionStyle` 的 `@media (hover: hover)` selectors 把动作文字换 `content.linkHover`（上游是 `opacity: 0.8`，不写字面量透明度）；横幅本体 / 图标 `tone` / 延迟淡出动画都在这一份里",
      ),
    },
  },
  {
    consumers: ["Tooltip"],
    upstream: `${PRIMITIVES}/Tooltip.module.css`,
    own: "Tooltip.css.ts",
    exceptions: {
      ".bubble[data-has-shortcut]": na("本包气泡没有快捷键槽（Tooltip.tsx 只传 label）"),
      ".bubble[data-has-shortcut]:not(:has(.label))": na("本包气泡没有快捷键槽"),
      ".bubble[data-pinned]": na("本包不做钉住（悬停 / 聚焦自动出现）"),
      ".bubble[data-portal]": na(
        "气泡始终在 body 的 top layer（popover），不需要 portal 档的 z-index",
      ),
      ".bubble[data-side=bottom]": rewritten(
        "Tooltip.css.ts",
        "整表重写：不写上游那条 transform 位移 —— ui-sdk 写的 left/top 已经是气泡左上角的最终坐标，没有位移就不需要复位（原 `Tooltip.module.css` 那 9 行随之删除）",
      ),
      ".bubble[data-side=bottom][data-align=end]": rewritten(
        "Tooltip.css.ts",
        "整表重写：同上（端对齐的位移不写，也就不复位）",
      ),
      ".bubble[data-side=left]": rewritten(
        "Tooltip.css.ts",
        "整表重写：同上（竖直居中的位移不写）",
      ),
      ".bubble[data-side=right]": rewritten(
        "Tooltip.css.ts",
        "整表重写：同上（竖直居中的位移不写）",
      ),
      ".bubble[data-side=top]": rewritten(
        "Tooltip.css.ts",
        "整表重写：同上（水平居中 + 上移的位移不写）",
      ),
      ".bubble[data-side=top][data-align=end]": rewritten(
        "Tooltip.css.ts",
        "整表重写：同上（端对齐的位移不写）",
      ),
      ":global(:where(html[data-platform=darwin])) .bubble": na(
        "气泡在 top layer 里，不在窗口拖拽区上：不抄那条 -webkit-app-region: no-drag",
      ),
    },
  },
  {
    consumers: ["StateDot", "Spinner"],
    upstream: `${PRIMITIVES}/StateDot.module.css`,
    own: "StateDot.css.ts",
    exceptions: {
      ".dot[data-state=done]": rewritten(
        "StateDot.css.ts",
        "整表重写：`stateDotStyle` 的 `[data-state=done]` 选择器换 our semantic（上游 state-success-primary）",
      ),
      ".dot[data-state=error]": rewritten(
        "StateDot.css.ts",
        "整表重写：`stateDotStyle` 的 `[data-state=error]` 选择器换 our semantic（上游 state-error-primary）",
      ),
      ".dot[data-state=idle]": rewritten(
        "StateDot.css.ts",
        "整表重写：`stateDotStyle` 的 `[data-state=idle]` 选择器换 our semantic（上游 state-idle-primary）",
      ),
      ".dot[data-state=warning]": rewritten(
        "StateDot.css.ts",
        "整表重写：`stateDotStyle` 的 `[data-state=warning]` 选择器换 our semantic（上游 state-warn-primary）",
      ),
      ".spinnerClip[data-side=left]": rewritten(
        "Spinner.css.ts",
        "整表重写：`spinnerClipStyle` 的 `&[data-side=left]` 选择器（left: 0）",
      ),
      ".spinnerClip[data-side=left] .spinnerArc": rewritten(
        "Spinner.css.ts",
        "整表重写：`globalStyle` 的后代规则（左半环的上色边、静息朝向与呼吸动画）",
      ),
      ".spinnerClip[data-side=right]": rewritten(
        "Spinner.css.ts",
        "整表重写：`spinnerClipStyle` 的 `&[data-side=right]` 选择器（right: 0）",
      ),
      ".spinnerClip[data-side=right] .spinnerArc": rewritten(
        "Spinner.css.ts",
        "整表重写：`globalStyle` 的后代规则（右半环的上色边、静息朝向与呼吸动画）",
      ),
      ".spinner[data-state-dot-restart] .spinnerArc": na(
        "不做动画相位重启（上游的 --dsh-state-dot-phase 相位同步本包不做）",
      ),
      ".spinner[data-state-dot-restart] .spinnerRotor": na("不做动画相位重启"),
      ".step[data-state=done]": na(
        "本包没有 step 外观（StateDot 只画圆点，Spinner 只吃 ongoing 档）",
      ),
      ".step[data-state=error]": na("本包没有 step 外观"),
      ".step[data-state=warning]": na("本包没有 step 外观"),
    },
  },
  {
    consumers: ["Tabs"],
    upstream: BIZ_CONVERSATION,
    own: "Tabs.css.ts",
    classes: [".viewTabs", ".tab", ".tabActive", ".tabLabel"],
    exceptions: {
      ".viewTabs": rewritten(
        "Tabs.css.ts",
        "整表重写：`tabsRecipe` 的 list 槽（flex-wrap / gap 32（our `space.8`）/ min-height 25）；上游 `.tabs` 容器不搬（本包没有那一层）",
      ),
      ".tab": rewritten(
        "Tabs.css.ts",
        "整表重写：`tabsRecipe` 的 tab 槽（35px 起高、10px 内距、13/16/500、三级字色；上游组件变量 `--dsh-tab-hit-inline` 消除成布局尺寸）",
      ),
      ".tab::after": rewritten(
        "Tabs.css.ts",
        "整表重写：选中条在 tab 槽的 `&::after` 选择器里（`radius.full` 配 `corner-shape: round`，对齐上游）",
      ),
      ".tabActive": rewritten(
        "Tabs.css.ts",
        "整表重写：上游挂 .tabActive 类；ui-sdk 把选中落成 part state `selected` → recipe 的 `selected: true` 变体（DOM 属性仍是 aria-selected）",
      ),
      ".tabActive::after": rewritten(
        "Tabs.css.ts",
        "整表重写：`selected: true` 变体里的 `&::after` 铺 business 蓝（上游 `state-business-primary` → our `content.accent`，不是主色）",
      ),
      ".tabLabel": rewritten(
        "Tabs.css.ts",
        "整表重写：`tabsTabLabelStyle`（max-width 88 + 单行截断）；它不是 ui-sdk 的 slot，用 `style()` 常量",
      ),
    },
  },
  {
    consumers: ["SeatButton"],
    upstream: BIZ_SEAT,
    own: "SeatButton.css.ts",
    classes: [".seat", ".seatIcon", ".seatLabel", ".chevron"],
    exceptions: {
      ".seat": rewritten(
        "SeatButton.css.ts",
        "整表重写：`seatButtonRecipe` 的 base（28px 起高、0 8px 内距、`radius.sm` 圆角 —— 上游就是 sm 圆角，不是 999px 胶囊、不需要 `corner-shape: round`）",
      ),
      ".seat[aria-expanded=true]": rewritten(
        "SeatButton.css.ts",
        '整表重写：recipe base 的 `&[aria-expanded="true"]` 选择器，与 props 的 `expanded` 落的 `seatButtonExpandedStyle` 同一条底色 `background.neutral.hover`',
      ),
      ".seat:disabled": rewritten(
        "SeatButton.css.ts",
        "整表重写：`disabled: true` 变体（cursor default + `content.disabled`：上游照抄引用的 `--dsw-alias-label-quaternary` 按 BATCH_RULES 落到 our 同义档）；ui-sdk 的 `state.disabled` 覆盖原生 disabled 与 `aria-disabled` 两个落点，pending 同一档",
      ),
      ".seat:not(:disabled):hover": rewritten(
        "SeatButton.css.ts",
        "整表重写：悬停底在 recipe base 的 `@media (hover: hover)` selectors，挡板 `:not(:disabled):not([aria-disabled='true'])` 排掉两种禁用落点",
      ),
      ".seatIcon": rewritten(
        "SeatButton.css.ts",
        "整表重写：`seatButtonIconStyle`（图标槽 `inline-flex` 对齐 + 不参与收缩；本包 DOM 里图标直接是 flex item）",
      ),
      ".seatLabel": rewritten(
        "SeatButton.css.ts",
        "整表重写：`seatButtonLabelStyle`（min-width 0 + 省略号；容器查询 620px 以下视觉隐藏但仍在可访问性树里）",
      ),
      ".chevron": rewritten(
        "SeatButton.css.ts",
        "整表重写：`seatButtonChevronStyle`（`inline-flex` —— inline 会在 svg 下留 baseline descent；三级字色）",
      ),
    },
  },
  {
    consumers: ["ChoiceGroup"],
    upstream: BIZ_QUESTIONS,
    own: "ChoiceGroup.css.ts",
    classes: [
      ".options",
      ".optionRow",
      ".optionRowInteractive",
      ".optionSelected",
      ".option",
      ".customRow",
      ".customRowActive",
      ".customBlock",
      ".fieldInput",
      ".checkbox",
      ".checkboxChecked",
      ".number",
      ".badge",
      ".description",
      ".optionCopy",
      ".optionLine",
      ".optionLabel",
    ],
    exceptions: {
      ".options": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一列选项；本包不带外边距与纵向内距（间距只由 Fieldset 的 gap 给，判据 fieldset-spacing）",
      ),
      ".optionRow": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：本包把上游的行容器 + 行按钮并成一件（.choice）",
      ),
      ".optionRowInteractive:hover": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一档 hover 底，同在 @media (hover: hover) 里",
      ),
      ".optionRow[data-expanded] .option": na("本包 ChoiceGroup 没有展开态（行内文案不折行收起）"),
      ".optionRow[data-expanded] .description": na("本包 ChoiceGroup 没有展开态"),
      ".option": rewritten("ChoiceGroup.css.ts", "整表重写：同上：行容器与行按钮并成一件"),
      ".option:disabled": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：上游只有 cursor: default；本包另补 opacity: 0.4（与同包控件的禁用档一致）",
      ),
      ".optionSelected": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一对声明（border-color l2 + hover 底）",
      ),
      ".customRow": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组行几何（40px 高、8 12 8 8 内距、radius-md）",
      ),
      ".customRow:hover": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一档 hover 底，同在 @media (hover: hover) 里",
      ),
      ".customRow:focus-within:not(.customRowYielded)": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：本包没有 yielded 变体（聚焦与有草稿同一档）",
      ),
      ".customRowActive": na("本包自定义行不单设草稿态（有内容走 .checkboxChecked）"),
      ".customBlock": na(
        "本包把自定义块与文本域合成一件 MultilineField（.multiline），没有 .customBlock 外壳",
      ),
      ".customBlock:focus-within": na(
        "本包没有 .customBlock 外壳（聚焦环在 MultilineField 自己身上）",
      ),
      ".customBlock .fieldInput": na(
        "本包把自定义块与文本域合成一件 MultilineField（.multiline），没有 .customBlock 外壳",
      ),
      ".optionRow[data-expanded] .copyToggle": na(
        "本包 ChoiceGroup 没有展开态（行内文案不折行收起）",
      ),
      ".fieldInput": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组文本域声明（14px / 24px、无边框、field-sizing: content）",
      ),
      ".fieldInput::placeholder": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一档 placeholder 色",
      ),
      ".checkbox": rewritten("ChoiceGroup.css.ts", "整表重写：同一组声明（20px 座位、2px 下移）"),
      ".checkbox > svg": rewritten("ChoiceGroup.css.ts", "整表重写：同一组声明（勾叠在同一格上）"),
      ".checkbox::before": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组声明（14px 方框、0.5px 描边、radius-xs）",
      ),
      ".checkboxChecked": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：勾的颜色统一在 .checkbox 上（选中与未选中同色：前景色），本包没有单独的 .checkboxChecked 规则",
      ),
      ".checkboxChecked::before": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组声明（主色描边 + 填充）",
      ),
      ".number": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组声明（20px 序号方块、radius-xs、12px 数字）",
      ),
      ".badge": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组声明（11px 蓝字 + 浅蓝底、radius-xs）",
      ),
      ".description": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组声明（13px / 20px、三级字色）",
      ),
      ".optionCopy": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组声明（flex 1 + baseline 换行）",
      ),
      ".optionLine": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组声明（baseline 换行；行内缝 6px 取整到 our space.2(8)）",
      ),
      ".optionLabel": rewritten(
        "ChoiceGroup.css.ts",
        "整表重写：同一组声明（14px / 24px、500 字重）",
      ),
    },
  },
  {
    consumers: ["ListRowButton"],
    upstream: BIZ_ACTIVITY,
    own: "ListRowButton.css.ts",
    classes: [".rowLine", ".rowBody", ".rowInteractive"],
    exceptions: {
      ".rowLine": rewritten(
        "ListRowButton.css.ts",
        "整表重写：`listRowButtonRecipe` 的 base + 设计变体 `variant` 取 `card`（本包把上游的「行容器 + 行主体按钮」并成这一件行按钮；内距与圆角按本包卡片容器给：8/8 内距、`radius.md`）",
      ),
      ".rowLine:focus-visible": na(
        "焦点环归主题 focus.css（与 IconButton 同口径：主题统一颜色与线宽，不在这里再写一圈）",
      ),
      ".rowLine:has(> .rowBody:focus-visible)": na("本包没有内层 body（行按钮本身就是聚焦元素）"),
      ".rowLine[data-stop-active=true] .time": na("本包行按钮没有「停止」动作槽"),
      ".rowLine[data-stop-capable=true]:is(:hover, :focus-within, [data-stop-active=true]) .time":
        na("本包行按钮没有「停止」动作槽"),
      ".rowLine[data-stop-capable=true]:not(:hover):not(:focus-within):not([data-stop-active=true]) > .stop":
        na("本包行按钮没有「停止」动作槽"),
      ".rowBody": rewritten(
        "ListRowButton.css.ts",
        "整表重写：同上（行主体并进行按钮，`listRowButtonRecipe` 的 base + `variant` 取 `card`）",
      ),
      ".rowInteractive:hover": rewritten(
        "ListRowButton.css.ts",
        "整表重写：悬停底在 `listRowButtonRecipe` base 的 `@media (hover: hover)` selectors，挡板 `:not(:disabled):not([aria-disabled='true'])` 排掉两种禁用落点",
      ),
      "button.rowBody": rewritten(
        "ListRowButton.css.ts",
        "整表重写：cursor: pointer 在 `listRowButtonRecipe` 的 base 里",
      ),
      "button.rowBody::after": na("本包没有整行命中区的内层 body（行按钮本身就是按钮）"),
      "button.rowBody:focus-visible": na("焦点环归主题 focus.css"),
    },
  },
  {
    consumers: ["ListRowButton"],
    upstream: BIZ_SIDEBAR,
    own: "ListRowButton.css.ts",
    classes: [".panelRow"],
    exceptions: {
      ".collapsed .panelRow": na("本包行按钮不承担侧栏收起态（宽度由外层容器给）"),
      ".panelEntry .panelRow:hover": na(
        "外层条目的 hover 组合归业务容器（本包行按钮自己的 hover 见 .panel:hover）",
      ),
      ".panelEntryWide .panelRow": na("外层条目的布局归业务容器"),
      ".panelRow": rewritten(
        "ListRowButton.css.ts",
        "整表重写：设计变体 `variant` 取 `panel`（6px 缝取整到 `space.2`、32px 起高、5/9 内距取整到 4/8、3px 透明描边内缩、`radius.md` —— 上游侧栏根上的三个变量落成具体值）",
      ),
      ".panelRow:focus-visible": na("焦点环归主题 focus.css（与 IconButton 同口径）"),
      ".panelRow:hover": rewritten(
        "ListRowButton.css.ts",
        "整表重写：悬停底在 `listRowButtonRecipe` base 的 `@media (hover: hover)` selectors（两档共用），挡板排掉两种禁用落点",
      ),
      ".panelRow[aria-expanded=true]": na("本包 ListRowButton 没有展开态（不挂 aria-expanded）"),
    },
  },
];
