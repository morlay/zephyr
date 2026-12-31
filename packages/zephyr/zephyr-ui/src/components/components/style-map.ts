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

const same: StyleLanding = { kind: "same" };
const na = (why: string): StyleLanding => ({ kind: "na", why });
const extra = (selector: string, why: string): StyleLanding => ({ kind: "extra", selector, why });
const own = (selector: string, why: string): StyleLanding => ({ kind: "own", selector, why });
const recipeVariant = (variant: string, value: string | boolean, why: string): StyleLanding => ({
  kind: "recipe",
  variant,
  value: typeof value === "boolean" ? (value ? "true" : "false") : value,
  why,
});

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

/** 没有上游同名件、因此不建适配表的组件（为什么没有 —— 视觉仍住本包 `*.module.css`）。 */
export const NO_UPSTREAM_TABLE: Readonly<Record<string, string>> = {
  Accordion:
    "上游没有 accordion（只有业务语义的折叠行头 DisclosureRow.module.css：leading 状态图标 hover 换成 chevron、标题 13/24 三级字色）；行头按它 + 本包 RadioGroup 的 40px 行自写，行间分隔照 Separator 的 0.5px border-l2，展开档挂 ui-sdk 的 data-open",
  Avatar:
    "上游无同名件（只有 SiteGlyph / FishLogo 这类品牌图稿）；圆形头像 999px 配 corner-shape: round、bg-layer-2 底与二级字色，尺寸三档 24 / 32 / 40",
  Collapsible:
    "上游无同名件（DisclosureRow 是会话行头，不是可折叠块）；行头与同批 Accordion 同一档（40px 起高、radius-md、hover 底、data-open 时 chevron 换向），折叠体 13/20 三级字色",
  IconButton:
    "同名件在业务包 ui-chat（.action），数值已搬进本包 IconButton.module.css（框架层不依赖业务包）",
  MultilineField:
    "上游无同名件；照 QuestionComposer 的 customBlock / fieldInput，度量见 spacing-metrics 判据",
  VisuallyHidden: "上游无同名件；视觉隐藏手法照 @ui-sdk/core/dist/layer.css",
  Fieldset:
    "上游无同名件；题头间距节奏照 QuestionComposer 的 eyebrow / questionTitle，判据 fieldset-spacing",
  ListRow: "上游无同名件；行头与展开区度量见 spacing-metrics 判据，data-expanded 不画视觉",
  ListGroup: "上游无同名件；卡片底座与分组头，圆角走 --dsw-radius-lg",
  EmptyState: "上游无同名件；布局原语的阻塞提示同一档内距",
  RadioGroup:
    "上游无同名件（ui-primitives 没有 radio）；选项行照同包 ChoiceGroup.module.css（40px 起高 / 8 12 8 8 内距 / radius-md / 选中描边 l2），行首换成本包的单选圆点（16px 圈 + 8px 内点，corner-shape: round）",
  Field:
    "上游无同名件（只有设置页行用的 ConfigField.module.css）；字号与颜色档照它：标签 13/20/500 主字色、错误 12px 错误色，列内缝取我们的 space.2（8px 刻度），行的上下内距与分隔线归容器；样式在 Field.css.ts（slotsRecipe：slots = ui-sdk field 的 part 名，`invalid` 变体吃 part state）",
  Label:
    "上游无同名件；label 语义 = 主字色 + 13px/20px/500（照 ConfigField.module.css 的 .head label）",
  Separator:
    "上游无同名件；dsh 的线是 0.5px 的 border-l2（ConfigField 的行间分隔与 SearchField 的底边同值）→ our semantic `border.default`；样式在 Separator.css.ts（recipe，`orientation` 变体吃 ui-sdk separator 的 part state）",
  NumberInput:
    "上游无同名件；外壳与文字照上游 Input.module.css 的 .wrap / .input（32px 高、0 8 内距、0.5px border-l4、radius-md、layer-1 底、14/22），步进按钮是 dsh 风格 20×20 方按钮（radius-sm、hover 底、禁用 0.4）",
  PasswordInput:
    "上游无同名件；外壳照上游 Input.module.css 的 .wrap，尾部显示 / 隐藏按钮照 SearchField.module.css 的 .clear（24×24、radius-sm、hover 底、focus-visible 环内缩 2px）",
  Select:
    "上游无同名件（ui-primitives 没有 select）；触发按钮外壳照 Input.module.css 的 .wrap（32px 高、0.5px border-l4、radius-md、layer-1 底），浮层材质复用 MenuSurface.module.css 的 .surface / .material（与 Menu 同一做法），卡片与行照 Menu.module.css 的 .list / .item / .check（34px 行高、6 8 内距、13/20、radius-md、hover 底、禁用 0.4）；定位归 ui-sdk（popover + 内联坐标），本包只把 .surface 的 relative 复位成 fixed",
  Combobox:
    "上游无同名件；外壳照 Input.module.css 的 .wrap，尾部展开按钮照 SearchField.module.css 的 .clear（24×24、radius-sm、hover 底），浮层材质复用 MenuSurface.module.css 的 .surface / .material，卡片与行照 Menu.module.css 的 .list / .item / .check",
  Autocomplete:
    "上游无同名件；外壳照 Input.module.css 的 .wrap，尾部展开按钮照 SearchField.module.css 的 .clear，浮层材质复用 MenuSurface.module.css 的 .surface / .material，行照 Menu.module.css 的 .item（ui-sdk 把匹配片段包在 <mark> 里：主色文字、不铺底）",
  Listbox:
    "上游无同名件；卡片与行照 Menu.module.css 的 .list / .item / .check（4px 内距、radius-lg、34px 行高、13/20），卡片描边与底色同本包 ListGroup.module.css（0.5px border-l2 + layer-1 底）",
  Command:
    "上游无同名件；卡片与行照 Menu.module.css 的 .list / .item / .shortcut（34px 行高、11/16 快捷键档），搜索框底边分隔照 SearchField.module.css（0.5px border-l2），正在跑的指令用 ui-sdk 的 data-pending",
  OtpInput:
    "上游无同名件；格子照 Input.module.css 的 .wrap（0.5px border-l4 描边、radius-md、layer-1 底），状态挂 ui-sdk 的 data-filled / data-active / data-fake-caret / data-disabled（透明 input 的定位与描边由 ui-sdk 内联样式给）",
  TokenInput:
    "上游无同名件；外壳照 Input.module.css 的 .wrap（0.5px border-l4、radius-md、layer-1 底），令牌 chip 照本包 Toggle.extra.module.css 的按下档（ghost-active 底 + 内描边），空格提示画在 ui-sdk 写的 aria-placeholder 上",
  TimeInput:
    "上游无同名件；外壳照 Input.module.css 的 .wrap（32px 高、0.5px border-l4、radius-md、layer-1 底、14/22），分段用主字色、段间文字三级字色（同本包 TimeInput 的上游参照 Input / Separator 档）",
  Calendar:
    "上游无同名件；卡片照本包 Select.module.css 的浮层卡片（8 内距、radius-lg、border-l2 描边、layer-1 底），格子 32px（radius-sm、hover 底、选中主色底 + 前景字色、今日主色字、外月三级字色、禁用 0.4），步进按钮照本包 Pagination.module.css 的 28×28 方按钮；状态全挂 ui-sdk 的 data-selected / data-today / data-outside / data-disabled / data-unavailable",
  ColorPicker:
    "上游无同名件；色域与色相滑块的底由 ui-sdk 写的渐变变量（--color-area-background / --color-slider-background）铺，圆点照上游 Switch.module.css 的圆形滑块档（前景色描边 + shadow-lv1），文本框照 Input.module.css 的 .wrap",
  DateInput:
    "上游无同名件；与同包 TimeInput.module.css 同一档：外壳照 Input.module.css 的 .wrap（32px 高、0.5px border-l4、radius-md、layer-1 底、14/22），分段等宽数字居中、段间文字三级字色",
  DatePicker:
    "上游无同名件；文本框外壳照 Input.module.css 的 .wrap，日历按钮照本包 Pagination.module.css 的 28×28 方按钮，浮层材质复用 MenuSurface.module.css 的 .surface / .material（与 Select 同一做法），网格与格子与同批 Calendar.module.css 同一档；定位归 ui-sdk（popover + 内联坐标），.content[data-slot] 复位成 fixed",
  ImageCropper:
    "上游无同名件（ZoomControls / ImageLightbox 是文档预览的浮层工具条，不是裁剪框）；视口 240px 高、radius-lg、bg-layer-3 底，裁剪框前景色描边 + color-mix 的 bg-base 遮罩（视口 overflow 裁掉框外那头），三分线只在 ui-sdk 落 data-dragging 时出现，把手 10px 方块按 data-position 摆在边与角上",
  Meter:
    "上游无同名件；与同批 Progress 同一档 4px 轨道（999px 配 corner-shape: round、bg-layer-3 底）+ 主色指示条（宽度由 ui-sdk 内联样式给），标题 13/20/500、数值 13/20 三级字色等宽数字",
  Pagination:
    "上游无同名件；页码与步进按钮照本包 IconButton.module.css 的 28×28 方按钮（radius-sm、hover 底、三级字色），当前页给主色底 + 前景字色（与上游 Button.module.css 的 primary 档同值），省略号三级字色",
  Popover:
    "上游无同名件；浮层材质复用 MenuSurface.module.css 的 .surface / .material（与 Menu / Select 同一做法），触发按钮外壳照 Input.module.css 的 .wrap，卡片内距与文字档照 Modal.module.css 的 .title / .description（12 16 内距、14/22/500 标题、13/20 描述）；定位归 ui-sdk（popover + 内联坐标），.content[data-slot] 复位成 fixed",
  Progress:
    "上游无同名件；4px 轨道（999px 配 corner-shape: round、bg-layer-3 底）+ 主色指示条（宽度由 ui-sdk 内联样式给），不定态（data-indeterminate）用一段来回扫的指示条（prefers-reduced-motion 下停住），标题 13/20/500、数值 13/20 三级字色等宽数字",
  Timeline:
    "上游无同名件；圆点照上游 StateDot.module.css 的 10px 座位内 8px 圆点（20% 内缩、corner-shape: round），连接线照本包 Separator 的 0.5px border-l2，文字档照本包 ListRow（标题 14/22/500、描述 13/20 三级字色、时间 12/18 三级字色等宽数字）",
  Rating:
    "上游无同名件（主题精灵里没有 star 字形，星形用 CSS clip-path 画）；每颗星 20px 格子，未填充 border-l2、填充与悬停预览 warn-primary（挂 ui-sdk 的 data-filled / data-partial / data-highlighted），焦点环挂在盖在星上的 radio 上",
  Resizable:
    "上游无同名件；6px 把手 + 1px 分隔线（照本包 Separator 的 border-l2），hover / 拖动 / data-hovering 时换主色，禁用 0.4；面板的 flex 与把手的 flex: none 由 ui-sdk 的内联样式给",
  Slider:
    "上游无同名件；4px 轨道（999px 配 corner-shape: round、bg-layer-3 底）+ 主色指示条（位置与宽度由 ui-sdk 内联样式给）+ 16px 圆形滑块（layer-1 底 + border-l4 描边 + shadow-lv1），焦点落在隐藏的原生 range 上所以环用 :has() 挂到滑块",
  AlertDialog:
    "上游无同名件（Modal.module.css 是最接近的模态：遮罩 + 卡片，但它是居中对话框、没有「等一个回答」的两个按钮）；视觉照它：遮罩 --dsw-alias-bg-mask-1 底 + --dsw-mask-blur 模糊、卡片 --dsw-alias-bg-layer-2 底 + --dsw-radius-panel + --dsw-elevation-prominent、标题 16/24/500、描述 14/22；两个回答照上游 Button.module.css 的 .sm / .primary 与 Button.extra.module.css 的 tone=danger；卡片是 popover，居中照本包 Modal.extra.module.css 的 position: fixed + inset: 0 + margin: auto",
  Carousel:
    "上游无同名件；幻灯片照本包 ListGroup 的卡片底座（0.5px border-l2 描边、layer-1 底、--dsw-radius-lg），翻页按钮照本包 IconButton 的 28×28 方按钮，指示点照本包 Pagination 的当前页档（主色底）；视口的 overflow / scroll-snap 与幻灯片的 flex-shrink / snap-align 由 ui-sdk 内联样式给",
  Drawer:
    "上游无同名件（Modal.module.css 是最接近的模态：遮罩 + 卡片）；遮罩与卡片照它（--dsw-alias-bg-mask-1 底 + --dsw-mask-blur 模糊、--dsw-alias-bg-layer-2 底、--dsw-radius-panel 圆角、--dsw-elevation-prominent 阴影、标题 16/24/500、描述 14/22），尺寸与「只在开口边圆角」按 ui-sdk 的 data-side 给；位置与 translate 归 ui-sdk（卡片在它的全屏视口里）",
  NavigationMenu:
    "上游无同名件；面板材质复用上游 MenuSurface.module.css 的 .surface（圆角 --dsw-radius-lg）与菜单材质 token（--dsw-menu-surface-fill / --dsw-menu-backdrop-filter，与 Menu / Select 同一份），触发器照本包 Pagination 的方按钮档（28px、radius-sm、hover 底、data-open 铺底色），面板里的链接照上游 Menu.module.css 的行档；定位归 ui-sdk（视口是 popover + 内联 left/top，宽度读它写的 --viewport-width），上游 .surface 的 position: relative 被内联 fixed 压住、不需要复位",
  ScrollArea:
    "上游无同名件；8px 滚动条轨道照本包 Slider / Progress 的轨道档（999px 配 corner-shape: round），滑块用主题的滚动条 token（--dsw-alias-scrollbar-bg-l2 / --dsw-alias-scrollbar-hover-l2，与 Select 的滚动条同值）；根与视口的 overflow、滚动条的 position / 偏移、滑块的长度与位移都是 ui-sdk 的内联样式",
  Stepper:
    "上游无同名件；序号圈是 24px 圆（999px 配 corner-shape: round：当前步主色底 + 前景字色、已完成主色描边、未到三级字色），连接线照本包 Separator 的 0.5px border-l2，标题 / 说明照本包 ListRow 的 14/22/500 与 13/20 三级字色，上一步 / 下一步照上游 Button.module.css 的 .sm / .primary；状态挂 ui-sdk 的 data-complete / data-current / data-upcoming / data-disabled",
  Toolbar:
    "上游无同名件；按钮照上游 Button.module.css 的 .sm 档（28px 高、--dsw-radius-sm、12/18、hover 底），分隔线照本包 Separator 的 0.5px border-l2，外框照本包 Input.module.css 的容器档（0.5px border-l3、radius-md、layer-1 底）；禁用是 ui-sdk 落的 aria-disabled + data-disabled（不是原生 disabled）",
  Tree: "上游无同名件（JsonTree.module.css 属于业务文档块，不是可聚焦的树控件）；行照上游 Menu.module.css 的行档（34px 起高、6 8 内距、radius-md、13/20），缩进靠 TreeGroup 的内距（不读 ui-sdk 的层级变量），展开箭头用 IconChevronRightOutlineRegular 并在 data-expanded 时旋转 90°",
  TriggerMenu:
    "上游无同名件；输入框照上游 Input.module.css 的 .wrap（0.5px border-l4、radius-md、layer-1 底、14/22），建议浮层的材质用菜单的 --dsw-menu-surface-fill / --dsw-menu-backdrop-filter（与 Menu / Select 同一份），行照上游 Menu.module.css 的行档（34px 起高、6 8 内距、radius-md、13/20、data-highlighted 铺 hover 底）；浮层由 ui-sdk 自己渲染（挂在光标上的 popover、进 body 的 top layer），样式钩子是 ui-sdk 的 data-slot（本包表的裸属性选择器）",
  Waterfall:
    "上游无同名件；行照本包 Tree 的行档（28px 起高、radius-sm），span 条是 4px 胶囊（999px 配 corner-shape: round、主色，位置与长度读 ui-sdk 内联写的 --waterfall-start / --waterfall-size），时间轴刻度照本包 Timeline 的时间行（12/18 三级字色等宽数字，位置读 --waterfall-tick），列分隔线照本包 Separator 的 0.5px border-l2",
};

/** 全量适配声明（判据按这张表跑）。 */
export const STYLE_TABLES: readonly StyleTableAdaptation[] = [
  {
    consumers: ["Button"],
    upstream: `${PRIMITIVES}/Button.module.css`,
    own: "Button.extra.css.ts",
    exceptions: {
      ".button:disabled": recipeVariant(
        "disabled",
        true,
        "上游只写 :disabled；ui-sdk 在 focusableWhenDisabled 下不落原生 disabled，改落 aria-disabled + data-disabled —— 禁用视觉挂在 ui-sdk state 的 `disabled: true` 变体上（pending 也落 aria-disabled，由 `pending: true` 变体吃同一条视觉；上游无 pending 档，不另造视觉）",
      ),
      ".ghost:active:not(:disabled)": recipeVariant(
        "disabled",
        true,
        "禁用但可聚焦时该伪类仍会命中：`disabled: true` 变体里把 --dsw-alias-interactive-bg-active 重绑成 transparent（过渡期例外：上游表还在读 --dsw-*）",
      ),
      ".ghost:hover:not(:disabled)": recipeVariant(
        "disabled",
        true,
        "禁用但可聚焦时仍会命中：把 --dsw-alias-interactive-bg-hover 重绑成 transparent",
      ),
      ".outline:hover:not(:disabled)": recipeVariant(
        "disabled",
        true,
        "禁用时把 --dsw-alias-interactive-bg-hover 重绑成 transparent（outline 的 hover 底读它）",
      ),
      ".primary:hover:not(:disabled)": recipeVariant(
        "disabled",
        true,
        "禁用时把 --dsw-alias-button-primary-hover 重绑回 --dsw-alias-button-primary-fill",
      ),
      ".toolbar:hover:not(:disabled)": recipeVariant(
        "disabled",
        true,
        "禁用时把 --dsw-alias-button-tool-bar-hover 重绑回 --dsw-alias-button-tool-bar-fill",
      ),
    },
  },
  {
    consumers: ["Input"],
    upstream: `${PRIMITIVES}/Input.module.css`,
    own: null,
    exceptions: {
      ".wrap:focus-within": same,
    },
  },
  {
    consumers: ["Switch"],
    upstream: `${PRIMITIVES}/Switch.module.css`,
    own: null,
    exceptions: {
      ".switch:disabled": same,
      ".switch:focus-visible": same,
      ".switch[aria-checked=false] .thumb": same,
      ".switch[aria-checked=true]": same,
      ".switch[aria-checked=true] .thumb": same,
    },
  },
  {
    consumers: ["SegmentedControl"],
    upstream: `${PRIMITIVES}/SegmentedControl.module.css`,
    own: "SegmentedControl.extra.module.css",
    exceptions: {
      ".tab:disabled": extra(
        '.tab[data-slot][aria-disabled="true"]',
        "段自身禁用落原生 disabled（命中上游那条），组禁用只落 aria-disabled + data-disabled —— 禁用视觉同时挂到 aria-disabled 上",
      ),
      ".tab:focus-visible": same,
      ".tab:hover:not(:disabled)": extra(
        '.tab[data-slot][aria-disabled="true"]:hover',
        "组禁用时没有原生 disabled 可挡，hover 的跳档在禁用态被这条收回各档原色（双写 [data-slot] 压上游 (0,3,0)）",
      ),
      ".tab[aria-selected=true]": extra(
        '.tab[aria-checked="true"]',
        "ui-sdk 的段是 radio：aria-checked（+ data-checked）取代 aria-selected",
      ),
    },
  },
  {
    consumers: ["Checkbox"],
    upstream: `${PRIMITIVES}/Checkbox.module.css`,
    own: "Checkbox.extra.module.css",
    exceptions: {
      ".checkbox input:checked": extra(
        ".indicator[data-slot][data-checked]",
        "ui-sdk 的勾选框没有可见的原生 input：方框画在指示器（data-slot=checkbox-indicator）上，选中 / 不确定态读它的 data-checked / data-indeterminate（同一条主色描边 + 填充）",
      ),
      ".checkbox input:checked:not(:indeterminate) + .mark": extra(
        ".indicator[data-slot][data-checked] > svg",
        "同上：上游靠 input:checked + .mark 的兄弟关系露出勾；本包的勾在指示器里，默认隐藏、只在 data-checked 时显示（不确定态显示的是 ::after 的横线）",
      ),
      ".checkbox input:focus-visible": extra(
        ".checkbox[data-slot]:focus-visible",
        "焦点在根 button（role=checkbox）上，不在隐藏的原生 input 上：同一条环挂到根",
      ),
      ".checkbox:has(input:disabled)": extra(
        ".checkbox[data-slot][data-disabled]",
        "禁用是根上的原生 disabled + aria-disabled + data-disabled（ui-sdk 都落），同一条 cursor + opacity 0.5",
      ),
    },
  },
  {
    consumers: ["Toggle", "ToggleGroup"],
    upstream: `${PRIMITIVES}/Pill.module.css`,
    own: "Toggle.extra.module.css",
    exceptions: {
      ".interactive:disabled": same,
      ".interactive:focus-visible": same,
      ".interactive:hover:where(:not(:disabled):not(.active))": extra(
        ".pill[data-slot][data-pressed]",
        "上游靠 .active 类挡下 hover 底；ui-sdk 的按下态是 data-pressed，按下档挂到那条属性上（双写 [data-slot] 抬到 (0,3,0)，压过上游那条 (0,2,0)），按下态悬停不跳色",
      ),
    },
  },
  {
    consumers: ["HoverCard"],
    upstream: `${PRIMITIVES}/HoverCard.module.css`,
    own: "HoverCard.extra.module.css",
    exceptions: {
      ".copyable:focus-visible": na("本包不挂 .copyable（悬停卡里没有可复制的字段）"),
      ".preview[data-closing]": na(
        "本包不挂 .preview（卡片走上游 .card 一档；收起由 ui-sdk 的 popover 开关表达，没有淡出档）",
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
    own: "FileInput.extra.module.css",
    classes: [".card", ".label"],
    exceptions: {
      ".card": same,
      ".card svg": same,
      ".label": same,
      ".zone[data-active] .card": extra(
        ".card[data-slot][data-dragging]",
        "上游按整窗投放层的激活态写（.zone[data-active]）；本包的拖放区是表单里的一格，激活态挂 ui-sdk 的 data-dragging（同一条主色描边 + 文案升一档）",
      ),
      ".zone[data-quiet]:not([data-active]) .card": na(
        "本包不挂 .zone / data-quiet：拖放区始终可见，没有投放层的隐身档",
      ),
    },
  },
  {
    consumers: ["Menu", "Menubar"],
    upstream: `${PRIMITIVES}/Menu.module.css`,
    own: "Menu.extra.module.css",
    exceptions: {
      ".danger:focus-visible:not(:disabled)": extra(
        ".dangerRow.dangerRow[data-highlighted]",
        "ui-sdk 的键盘高亮是 data-highlighted（虚拟高亮，焦点不一定在行上），不是真实焦点上的 :focus-visible",
      ),
      ".danger:hover:not(:disabled):not([aria-disabled=true])": same,
      ".item:disabled": same,
      ".item:focus-visible:not(:disabled)": extra(
        ".row.row[data-highlighted]",
        "同上：键盘高亮落 data-highlighted；双写类名压上游的 (0,3,0)",
      ),
      ".item:hover:not(:disabled):not([aria-disabled=true])": same,
      ".item[aria-disabled=true]": same,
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
    own: "Menu.extra.module.css",
    exceptions: {
      ".backing[data-menu-phase=dismiss]": na(
        "本包不挂 .backing（darwin 的原生 vibrancy 垫底没有接）",
      ),
      ".backing[data-menu-phase=enter]": na("本包不挂 .backing"),
      ".backing[data-menu-phase=replace]": na("本包不挂 .backing"),
      ".backing[data-menu-phase]": na("本包不挂 .backing"),
      ".surface[data-menu-phase=dismiss] > *": na("ui-sdk 不写 data-menu-phase，退场动画不做"),
      ".surface[data-menu-phase=enter] > *": na("ui-sdk 不写 data-menu-phase，进场动画不做"),
      ".surface[data-menu-phase=replace] > *": na("ui-sdk 不写 data-menu-phase"),
      ".surface[data-menu-phase] > *": na("ui-sdk 不写 data-menu-phase"),
      ":global(html[data-platform=darwin]) .backing": na("本包不挂 .backing"),
    },
  },
  {
    consumers: ["Modal"],
    upstream: `${PRIMITIVES}/Modal.module.css`,
    own: "Modal.extra.module.css",
    exceptions: {
      ".close:hover": same,
      ".dialog:focus": same,
    },
  },
  {
    consumers: ["Tag"],
    upstream: `${PRIMITIVES}/Tag.module.css`,
    own: null,
    exceptions: {
      ".tag[data-tone=danger]": same,
      ".tag[data-tone=info]": same,
      ".tag[data-tone=neutral]": same,
      ".tag[data-tone=outline]": same,
      ".tag[data-tone=quiet]": same,
      ".tag[data-tone=solid]": same,
      ".tag[data-tone=success]": same,
      ".tag[data-tone=warning]": same,
    },
  },
  {
    consumers: ["Toast"],
    upstream: `${PRIMITIVES}/Toast.module.css`,
    own: null,
    exceptions: {
      ".action:hover": same,
    },
  },
  {
    consumers: ["Tooltip"],
    upstream: `${PRIMITIVES}/Tooltip.module.css`,
    own: "Tooltip.module.css",
    exceptions: {
      ".bubble[data-has-shortcut]": na("本包气泡没有快捷键槽（Tooltip.tsx 只传 label）"),
      ".bubble[data-has-shortcut]:not(:has(.label))": na("本包气泡没有快捷键槽"),
      ".bubble[data-pinned]": na("本包不做钉住（悬停 / 聚焦自动出现）"),
      ".bubble[data-portal]": na(
        "气泡始终在 body 的 top layer（popover），不需要 portal 档的 z-index",
      ),
      ".bubble[data-side=bottom]": extra(
        ".bubble[data-slot][data-side]",
        "上游按「left/top 指锚点边中点」写 transform 位移；ui-sdk 写的是气泡左上角的最终坐标，两套叠加会偏 —— 复位成 transform: none",
      ),
      ".bubble[data-side=bottom][data-align=end]": extra(
        ".bubble[data-slot][data-side]",
        "同上：端对齐的位移一并复位",
      ),
      ".bubble[data-side=left]": extra(
        ".bubble[data-slot][data-side]",
        "同上：竖直居中的位移一并复位",
      ),
      ".bubble[data-side=right]": extra(
        ".bubble[data-slot][data-side]",
        "同上：竖直居中的位移一并复位",
      ),
      ".bubble[data-side=top]": extra(
        ".bubble[data-slot][data-side]",
        "同上：水平居中 + 上移一整块的位移一并复位",
      ),
      ".bubble[data-side=top][data-align=end]": extra(
        ".bubble[data-slot][data-side]",
        "同上：端对齐的位移一并复位",
      ),
      ":global(:where(html[data-platform=darwin])) .bubble": same,
    },
  },
  {
    consumers: ["StateDot", "Spinner"],
    upstream: `${PRIMITIVES}/StateDot.module.css`,
    own: "StateDot.module.css",
    exceptions: {
      ".dot[data-state=done]": own(
        ".dot[data-state=done]",
        "本包 StateDot.module.css 自写同一组声明",
      ),
      ".dot[data-state=error]": own(
        ".dot[data-state=error]",
        "本包 StateDot.module.css 自写同一组声明",
      ),
      ".dot[data-state=idle]": own(
        ".dot[data-state=idle]",
        "本包 StateDot.module.css 自写同一组声明",
      ),
      ".dot[data-state=warning]": own(
        ".dot[data-state=warning]",
        "本包 StateDot.module.css 自写同一组声明",
      ),
      ".spinnerClip[data-side=left]": same,
      ".spinnerClip[data-side=left] .spinnerArc": same,
      ".spinnerClip[data-side=right]": same,
      ".spinnerClip[data-side=right] .spinnerArc": same,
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
    own: "Tabs.module.css",
    classes: [".viewTabs", ".tab", ".tabActive", ".tabLabel"],
    exceptions: {
      ".viewTabs": own(".list", "同一组布局声明（flex-wrap / gap 32 / min-height 25）"),
      ".tab": own(
        ".tab",
        "同一组声明，另加 font-family: inherit（本包是 <button> 原生控件，上游由全局字体继承）",
      ),
      ".tab::after": own(
        ".tab::after",
        "选中条：border-radius 999px + corner-shape: round（对齐上游）",
      ),
      ".tabActive": own(
        '.tab[aria-selected="true"]',
        "上游挂 .tabActive 类；ui-sdk 落 aria-selected 属性，样式只认 attrs",
      ),
      ".tabActive::after": own('.tab[aria-selected="true"]::after', "同上：选中条的落点"),
      ".tabLabel": own(".tabLabel", "同一组声明（max-width 88 + ellipsis）"),
    },
  },
  {
    consumers: ["SeatButton"],
    upstream: BIZ_SEAT,
    own: "SeatButton.module.css",
    classes: [".seat", ".seatIcon", ".seatLabel", ".chevron"],
    exceptions: {
      ".seat": own(".seat", "逐条同值（28px 高、0 8px 内距、--dsw-radius-sm 圆角）"),
      ".seat[aria-expanded=true]": own('.seat[aria-expanded="true"]', "同一档底色"),
      ".seat:disabled": own(
        ".seat:disabled",
        "同一条：cursor default + --dsw-alias-label-quaternary（未定义 token 照抄引用）",
      ),
      ".seat:not(:disabled):hover": own(
        '.seat:not(:disabled):not([aria-disabled="true"]):hover',
        "同一档底色，同在 @media (hover: hover) 里；另加 :not([aria-disabled]) 挡 focusableWhenDisabled",
      ),
      ".seatIcon": own(
        ".icon",
        "同一件事：图标不继承字色以外的颜色；本包 DOM 里图标直接是 flex item，另加 inline-flex 对齐",
      ),
      ".seatLabel": own(".label", "同一组声明（min-width 0 + ellipsis）"),
      ".chevron": own(".chevron", "同一组声明，另加 inline-flex（座位里箭头不偏基线）"),
    },
  },
  {
    consumers: ["ChoiceGroup"],
    upstream: BIZ_QUESTIONS,
    own: "ChoiceGroup.module.css",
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
      ".options": own(
        ".group",
        "同一列选项；本包不带外边距与纵向内距（间距只由 Fieldset 的 gap 给，判据 fieldset-spacing）",
      ),
      ".optionRow": own(".choice", "本包把上游的行容器 + 行按钮并成一件（.choice）"),
      ".optionRowInteractive:hover": own(
        ".choice:hover:not(:disabled)",
        "同一档 hover 底，同在 @media (hover: hover) 里",
      ),
      ".optionRow[data-expanded] .option": na("本包 ChoiceGroup 没有展开态（行内文案不折行收起）"),
      ".optionRow[data-expanded] .description": na("本包 ChoiceGroup 没有展开态"),
      ".option": own(".choice", "同上：行容器与行按钮并成一件"),
      ".option:disabled": own(
        ".choice:disabled",
        "上游只有 cursor: default；本包另补 opacity: 0.4（与同包控件的禁用档一致）",
      ),
      ".optionSelected": own(".choiceSelected", "同一对声明（border-color l2 + hover 底）"),
      ".customRow": own(".customRow", "同一组行几何（40px 高、8 12 8 8 内距、radius-md）"),
      ".customRow:hover": own(".customRow:hover", "同一档 hover 底，同在 @media (hover: hover) 里"),
      ".customRow:focus-within:not(.customRowYielded)": own(
        ".customRow:focus-within",
        "本包没有 yielded 变体（聚焦与有草稿同一档）",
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
      ".fieldInput": own(
        ".field",
        "同一组文本域声明（14px / 24px、无边框、field-sizing: content）",
      ),
      ".fieldInput::placeholder": own(".field::placeholder", "同一档 placeholder 色"),
      ".checkbox": own(".checkbox", "同一组声明（20px 座位、2px 下移）"),
      ".checkbox > svg": own(".checkbox > svg", "同一组声明（勾叠在同一格上）"),
      ".checkbox::before": own(
        ".checkbox::before",
        "同一组声明（14px 方框、0.5px 描边、radius-xs）",
      ),
      ".checkboxChecked": own(
        ".checkbox",
        "勾的颜色统一在 .checkbox 上（选中与未选中同色：前景色），本包没有单独的 .checkboxChecked 规则",
      ),
      ".checkboxChecked::before": own(".checkboxChecked::before", "同一组声明（主色描边 + 填充）"),
      ".number": own(".number", "同一组声明（20px 序号方块、radius-xs、12px 数字）"),
      ".badge": own(".badge", "同一组声明（11px 蓝字 + 浅蓝底、radius-xs）"),
      ".description": own(".description", "同一组声明（13px / 20px、三级字色）"),
      ".optionCopy": own(".copy", "同一组声明（flex 1 + baseline 换行）"),
      ".optionLine": own(".line", "同一组声明（baseline 换行 + 6px 间隙）"),
      ".optionLabel": own(".label", "同一组声明（14px / 24px、500 字重）"),
    },
  },
  {
    consumers: ["ListRowButton"],
    upstream: BIZ_ACTIVITY,
    own: "ListRowButton.module.css",
    classes: [".rowLine", ".rowBody", ".rowInteractive"],
    exceptions: {
      ".rowLine": own(".row", "本包把上游的「行容器 + 行主体按钮」并成这一件行按钮（.row）"),
      ".rowLine:focus-visible": na(
        "焦点环归主题 focus.css（与 IconButton 同口径：主题统一颜色与线宽，不在这里再写一圈）",
      ),
      ".rowLine:has(> .rowBody:focus-visible)": na("本包没有内层 body（行按钮本身就是聚焦元素）"),
      ".rowLine[data-stop-active=true] .time": na("本包行按钮没有「停止」动作槽"),
      ".rowLine[data-stop-capable=true]:is(:hover, :focus-within, [data-stop-active=true]) .time":
        na("本包行按钮没有「停止」动作槽"),
      ".rowLine[data-stop-capable=true]:not(:hover):not(:focus-within):not([data-stop-active=true]) > .stop":
        na("本包行按钮没有「停止」动作槽"),
      ".rowBody": own(".row", "同上：行主体并进行按钮"),
      ".rowInteractive:hover": own(
        '.card:hover:not(:disabled):not([aria-disabled="true"])',
        "同一档 hover 底（card 档），同在 @media (hover: hover) 里；另加禁用挡板",
      ),
      "button.rowBody": own(".row", "cursor: pointer 已在 .row"),
      "button.rowBody::after": na("本包没有整行命中区的内层 body（行按钮本身就是按钮）"),
      "button.rowBody:focus-visible": na("焦点环归主题 focus.css"),
    },
  },
  {
    consumers: ["ListRowButton"],
    upstream: BIZ_SIDEBAR,
    own: "ListRowButton.module.css",
    classes: [".panelRow"],
    exceptions: {
      ".collapsed .panelRow": na("本包行按钮不承担侧栏收起态（宽度由外层容器给）"),
      ".panelEntry .panelRow:hover": na(
        "外层条目的 hover 组合归业务容器（本包行按钮自己的 hover 见 .panel:hover）",
      ),
      ".panelEntryWide .panelRow": na("外层条目的布局归业务容器"),
      ".panelRow": own(
        ".panel",
        "同一组声明（gap 6 / 32px 高 / 5 9 内距 / 3px 描边内缩 / radius-md）",
      ),
      ".panelRow:focus-visible": na("焦点环归主题 focus.css（与 IconButton 同口径）"),
      ".panelRow:hover": own(
        '.panel:hover:not(:disabled):not([aria-disabled="true"])',
        "同一档 hover 底，同在 @media (hover: hover) 里；另加禁用挡板",
      ),
      ".panelRow[aria-expanded=true]": na("本包 ListRowButton 没有展开态（不挂 aria-expanded）"),
    },
  },
];
