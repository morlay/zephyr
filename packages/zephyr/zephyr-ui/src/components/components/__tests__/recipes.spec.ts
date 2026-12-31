// 判据：组件 recipe（`*.css.ts`）与 ui-sdk 的对应 —— 「vanilla-extract/recipes 和 ui-sdk 是完全对应的」。
//
//   · recipe 的 variants 键要么是 ui-sdk 对应 primitive 的 part state 字段（`disabled` / `pending` / `orientation` /
//     `invalid` …，boolean 变体写 `true` / `false`），要么是我们的设计变体（`size` / `variant` / `tone` / `intent`）；
//   · `slotsRecipe` 的 slot 名 ⊆ ui-sdk 该 primitive 的 slot 名（slot 名就是 ui-sdk 的 `data-slot` 名）；
//   · 用了 ui-sdk state 字段的 recipe，TSX 的类名走 `className={(state) => …}`（state 回调直接进 recipe），
//     不自己拼状态选择器；**纯 `style()` 常量（没有 state 的静态外观）不在这一条里**；
//   · 自有 `*.module.css` 只减不增（阶段 A 基线 64 → 62；批 1 迁走 8 个 → 54；批 2 迁走 2 个 → 52；批 3 迁走 7 个 → 45；批 4a 迁走 14 个 → 31；批 4b 迁走 16 个 → 15；批 4c 迁走最后 15 个 → 0：组件目录没有自有 `*.module.css` 了）。
import { readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { parseRecipeSource } from "./support/recipes-source.ts";

/** 本包组件目录（`../` 相对本文件）。 */
const COMPONENTS = new URL("../", import.meta.url);

/** `@ui-sdk/core` 的 primitive 定义目录（`dist/components/`）。 */
const UI_SDK_COMPONENTS = new URL(
  "../../../../node_modules/@ui-sdk/core/dist/components/",
  import.meta.url,
);

/** 我们的设计变体词表（ui-sdk 是 headless，没有这些；组件 props 的受控词表）。 */
const DESIGN_VARIANTS = ["size", "variant", "tone", "intent"] as const;

/**
 * ui-sdk 各 primitive 的 part state 字段（从 `@ui-sdk/core/dist/components/<p>/<p>.d.ts` 的 `*State` 类型抄来；
 * 下面有测试对照 d.ts 防漂移）。boolean 变体在 recipe 里写 `true` / `false`（`BooleanMap` 自动接受）。
 */
const UI_SDK_STATE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  button: ["disabled", "pending", "error"],
  separator: ["orientation"],
  field: ["disabled", "required", "focused", "invalid", "valid", "message"],
  input: ["filled", "disabled", "readOnly", "required"],
  switch: ["checked", "disabled", "readOnly", "required"],
  menu: [
    "open",
    "disabled",
    "nested",
    "presentation",
    "payload",
    "highlighted",
    "pending",
    "error",
    "checked",
    "value",
  ],
  toggle: ["pressed", "mixed", "disabled"],
  "toggle-group": ["value", "multiple", "disabled", "orientation"],
  // 批 3：勾选框（`CheckboxState`：指示器与根共用这一份 part state，见 `ALIASED_STATE`）。
  checkbox: ["checked", "indeterminate", "disabled", "readOnly", "required"],
  // 批 3：文件输入 —— 根的 `value` / `dragging`、拖放区的 `dragging` / `dragAccept` / `dragReject`、项与移除按钮的 `file` / `index`。
  "file-input": [
    "value",
    "disabled",
    "required",
    "dragging",
    "dragAccept",
    "dragReject",
    "file",
    "index",
  ],
  // 批 3：悬停卡（content / trigger 的 `open` 与 content 的 `payload`）。
  "hover-card": ["open", "payload"],
  // 批 3：模态框走的 dialog（`content` / `backdrop` 的 `open` 等）。
  dialog: [
    "open",
    "disabled",
    "nested",
    "nestedOpen",
    "modal",
    "stack",
    "payload",
    "pending",
    "presentation",
    "error",
    "text",
  ],
  // 批 3：分段控件（段的 `checked` / `disabled`、指示器的 `direction` 等）。
  "segmented-control": [
    "value",
    "disabled",
    "readOnly",
    "required",
    "orientation",
    "checked",
    "direction",
  ],
  // 批 3：气泡（content 的 `open` / `instant` / `payload`、快捷键槽的 `text` 等）。
  tooltip: ["open", "instant", "payload", "text", "unnamed", "type", "shortcut", "apple"],
  // 批 4a：头像（`AvatarState`：图片加载到哪一步）。
  avatar: ["loadingStatus"],
  // 批 4a：量值条（`MeterState` 的读数 / 百分比与 `MeterValueState` 的格式化文字）。
  meter: ["value", "percent", "text"],
  // 批 4a：进度条（`ProgressState` 的读数 / 百分比 / 状态与 `ProgressValueState` 的文字）。
  progress: ["value", "percent", "status", "text"],
  // 批 4a：滚动区（根 / 滚动条 / 滑块 / 跳到底按钮的 part state：方向、可见、滚动、悬停、拖动）。
  "scroll-area": [
    "overflowX",
    "overflowY",
    "atStart",
    "atEnd",
    "scrolling",
    "hovering",
    "sticking",
    "orientation",
    "visible",
    "dragging",
  ],
  // 批 4a：一次性口令（`OTPInputState` 的整值 / 位数 / 聚焦 / 填满 / 禁用与 `OTPInputSlotState` 的下标 / 聚焦 / 禁用）。
  "otp-input": ["value", "slots", "focused", "complete", "disabled", "index"],
  // 批 4a：工具栏（根 / 按钮 / 分隔线 / 组的 part state：方向与禁用）。
  toolbar: ["orientation", "disabled"],
  // 批 4a：tab 行（`TabsState` 的 value / orientation / direction 与 list / tab / panel 的 selected / disabled）。
  tabs: ["value", "orientation", "direction", "selected", "disabled"],
  // 批 4a：滑块（`SliderState` 的读数 / 禁用 / 只读 / 必填 / 拖动 / 方向与 `SliderThumbState` / `SliderValueState`）。
  slider: [
    "value",
    "disabled",
    "readOnly",
    "required",
    "dragging",
    "orientation",
    "index",
    "thumbValue",
    "percent",
    "text",
  ],
  // 批 4a：菜单栏（`MenubarState` 的方向 / 禁用 / 展开 / 模态；触发器的 open / disabled 是同一组字段名）。
  menubar: ["orientation", "disabled", "open", "modal"],
  // 批 4b：可调分栏（`ResizableState` / `ResizablePanelState` / `ResizableHandleState` 三份 part state 的并集）。
  resizable: [
    "orientation",
    "disabled",
    "dragging",
    "layout",
    "size",
    "collapsed",
    "collapsible",
    "hovering",
  ],
  // 批 4b：可折叠块（`CollapsibleState` 与它的 trigger / panel 同一份）。
  collapsible: ["open", "disabled"],
  // 批 4b：列表框（`ListboxState` 的 multiple / orientation / items 与 `ListboxItemState` 的 highlighted / selected）。
  listbox: [
    "multiple",
    "orientation",
    "disabled",
    "readOnly",
    "required",
    "items",
    "highlighted",
    "selected",
  ],
  // 批 4b：密码输入（`PasswordInputState`：显隐 / CapsLock / 填满 / 禁用 / 只读 / 必填）。
  "password-input": ["visible", "capsLock", "filled", "disabled", "readOnly", "required"],
  // 批 4b：数字输入（`NumberInputState` + `NumberInputButtonState` 的 `atBound`）。
  "number-input": ["value", "disabled", "readOnly", "required", "scrubbing", "atBound"],
  // 批 4b：树（`TreeState` 的 mode / checkable / disabled 与 `TreeItemState` / `TreeGroupState` 的行 state）。
  tree: [
    "mode",
    "checkable",
    "disabled",
    "expanded",
    "selected",
    "checked",
    "branch",
    "level",
    "current",
    "loading",
    "failed",
    "pending",
  ],
  // 批 4b：分页（`PaginationState` 的 page / pageCount / items 与链接的 `current`、步进的 `disabled`）。
  pagination: ["page", "pageCount", "items", "current", "disabled"],
  // 批 4b：时间线（`TimelineState` 的 orientation / feed / busy 与 `TimelineItemState` 的 status）。
  timeline: ["orientation", "feed", "busy", "status"],
  // 批 4b：折叠面板组（`AccordionState` 的 value / multiple / disabled 与 `AccordionItemState` 的 open / index）。
  accordion: ["value", "disabled", "multiple", "open", "index"],
  // 批 4b：令牌输入（`TokenInputEditorState` 的 empty / disabled / readOnly 与 `TokenInputTokenState` 的其余字段）。
  "token-input": ["empty", "disabled", "readOnly", "token", "selected", "pending", "unresolved"],
  // 批 4b：颜色选择（`ColorPickerState` 与滑块的 `channel` / `channelValue`、色块的 `selected`）。
  "color-picker": [
    "value",
    "color",
    "space",
    "disabled",
    "readOnly",
    "required",
    "outOfGamut",
    "channel",
    "channelValue",
    "orientation",
    "selected",
  ],
  // 批 4b：触发菜单（`TriggerMenuInputState` / `TriggerMenuContentState` / `TriggerMenuItemState` /
  // `TriggerMenuEmptyState` / `TriggerMenuStatusState` / `TriggerMenuHintState` 六份 part state 的并集）。
  "trigger-menu": [
    "open",
    "trigger",
    "query",
    "argument",
    "status",
    "items",
    "highlighted",
    "disabled",
    "loading",
    "empty",
    "count",
    "hint",
  ],
  // 批 4b：轮播（`CarouselState` 的 page / playing / canNext 与 viewport / item / step / indicator 的 part state）。
  carousel: [
    "page",
    "pageCount",
    "playing",
    "orientation",
    "canPrevious",
    "canNext",
    "dragging",
    "index",
    "active",
    "inView",
    "disabled",
    "selected",
    "paused",
  ],
  // 批 4b：指令面板（`CommandState` 的 page / loading 与 list 的 status / items、item 的 highlighted / pending / error）。
  command: [
    "page",
    "loading",
    "status",
    "items",
    "highlighted",
    "disabled",
    "pending",
    "error",
    "text",
  ],
  // 批 4c：弹出卡片（trigger 的 open / disabled；content 的 open / modal / presentation / payload；短键盘文本）。
  popover: ["open", "disabled", "modal", "presentation", "payload", "text", "apple"],
  // 批 4c：单选组（`RadioGroupState` 的 value / disabled / readOnly / required 与 `RadioState` 的 checked）。
  radio: ["value", "disabled", "readOnly", "required", "checked"],
  // 批 4c：日历（`CalendarState` / `CalendarDayState` / `CalendarHeadingState` / `CalendarGridState` 等各 part state 的并集）。
  calendar: [
    "value",
    "month",
    "mode",
    "disabled",
    "readOnly",
    "focused",
    "anchor",
    "label",
    "options",
    "weekdays",
    "weeks",
    "weekday",
    "name",
    "date",
    "selected",
    "today",
    "outside",
    "unavailable",
    "rangeStart",
    "rangeEnd",
    "inRange",
  ],
  // 批 4c：瀑布图（行 part state 的 expanded / selected / branch / level、刻度的 time / position / outside 等）。
  waterfall: [
    "range",
    "expanded",
    "selected",
    "branch",
    "level",
    "ticks",
    "time",
    "label",
    "position",
    "outside",
  ],
  // 批 4c：导航菜单（根 / 列表 / 项 / 触发器 / 面板 / 链接 / 视口的 part state：open / disabled / current 等）。
  "navigation-menu": ["value", "open", "orientation", "nested", "disabled", "motion", "current"],
  // 批 4c：下拉选择（trigger / value / content / item 的 part state：open / disabled / placeholder / highlighted / selected 等）。
  select: [
    "open",
    "disabled",
    "readOnly",
    "required",
    "placeholder",
    "value",
    "label",
    "labels",
    "presentation",
    "multiple",
    "items",
    "status",
    "highlighted",
    "selected",
  ],
  // 批 4c：抽屉（content 的 side / snapPoint / dragging / expanded / interactive、backdrop 的 interactive、handle 的 canExpand 等）。
  drawer: [
    "snapPoint",
    "expanded",
    "dragging",
    "side",
    "interactive",
    "canExpand",
    "canCollapse",
    "open",
  ],
  // 批 4c：组合框（input / content / item / chip / clear 等的 part state：open / disabled / highlighted / selected 等）。
  combobox: [
    "open",
    "disabled",
    "readOnly",
    "required",
    "presentation",
    "multiple",
    "status",
    "items",
    "highlighted",
    "selected",
    "maxReached",
    "query",
    "pending",
    "error",
    "count",
    "labels",
    "value",
    "label",
  ],
  // 批 4c：自动补全（input / trigger / content / item 的 part state：open / disabled / highlighted 等）。
  autocomplete: [
    "open",
    "disabled",
    "readOnly",
    "required",
    "presentation",
    "status",
    "items",
    "highlighted",
  ],
  // 批 4c：步骤条（`StepperState` 的 value / orientation / hasNext / hasPrevious 与 item 的 status / disabled）。
  stepper: ["value", "orientation", "hasNext", "hasPrevious", "status", "disabled"],
  // 批 4c：日期选择（`DatePickerState` / `DatePickerInputState` / `DatePickerPresetState` / `DatePickerClearState` 的并集）。
  "date-picker": [
    "value",
    "mode",
    "open",
    "disabled",
    "readOnly",
    "invalid",
    "presentation",
    "placeholder",
    "example",
    "selected",
    "empty",
  ],
  // 批 4c：图片裁剪（`ImageCropperState` 与 `ImageCropperHandleState` 的 position）。
  "image-cropper": [
    "crop",
    "zoom",
    "loading",
    "error",
    "dragging",
    "mode",
    "shape",
    "disabled",
    "position",
  ],
};

/** ui-sdk primitive 的定义文件（`dist/components/` 相对）：目录名 / 文件名与 primitive 名不同的一律登记。 */
const PRIMITIVE_FILES: Readonly<Record<string, { readonly dts: string; readonly dir: string }>> = {
  // `toggle-group` 与 `toggle` 同住 `toggle/`（`toggle-group.js` 里是它的 slots / parts）。
  "toggle-group": { dts: "toggle/toggle-group.d.ts", dir: "toggle/" },
  // 列表框的 d.ts 是 `listbox-root.d.ts`（没有 `listbox.d.ts`）；slots / parts 拆在 `listbox-root-parts.js`。
  listbox: { dts: "listbox/listbox-root.d.ts", dir: "listbox/" },
};

/** `@ui-sdk/core` 的 dist 根（`d.ts` 与 foundation 里的共享状态类型都从这里读）。 */
const UI_SDK_DIST = new URL("../../../../node_modules/@ui-sdk/core/dist/", import.meta.url);

/**
 * `*State` 是 Omit 别名的 primitive（d.ts 里没有对象字面量可抽）：登记必须等于被引用状态类型的字段
 * 减去被省略的那几个 —— 上游改了被引用的 state，这里会红。
 */
const ALIASED_STATE: Readonly<
  Record<
    string,
    {
      readonly alias: string;
      /** 被引用状态类型的定义文件（`dist/` 相对）与类型名。 */
      readonly source: string;
      readonly type: string;
      readonly omitted: readonly string[];
    }
  >
> = {
  switch: {
    alias: 'type SwitchState = Omit<CheckboxState, "indeterminate">;',
    source: "foundation/forms/toggle-control.d.ts",
    type: "CheckboxState",
    omitted: ["indeterminate"],
  },
  // 勾选框的 part state 是别名：d.ts 里 `CheckboxIndicatorState = CheckboxState`（指示器的 state 就是它），
  // `CheckboxToggleState` 只是 api 内部 state（`exiting` / `controls` 不是 part state，不收）。
  checkbox: {
    alias: "type CheckboxIndicatorState = CheckboxState;",
    source: "foundation/forms/toggle-control.d.ts",
    type: "CheckboxState",
    omitted: [],
  },
};

/**
 * `.css.ts` → ui-sdk primitive 名（`null` = 这个件不用 ui-sdk 的状态 / 槽，纯静态或只有设计变体）。
 * 文件名推不出 primitive 名的一律在这里登记（`IconButton` 用 `button`；`Tag` / `Label` / `Spinner` 这些没有同名 primitive）。
 * 下面有测试校验这张表没有过期条目，且每个 `.css.ts` 都能落地到一个 primitive 或显式的 `null`。
 */
const CSS_PRIMITIVE: Readonly<Record<string, string | null>> = {
  "IconButton.css.ts": "button",
  // 批 3：七个组件的样式表 —— 六个吃同名 ui-sdk primitive 的 part state；`Toast.css.ts` 例外（本包 Toast 自写
  // portal 与计时器，不走 ui-sdk 的 toast primitive，只有设计变体 `tone`）。
  "Checkbox.css.ts": "checkbox",
  "FileInput.css.ts": "file-input",
  "HoverCard.css.ts": "hover-card",
  "Modal.css.ts": "dialog",
  "SegmentedControl.css.ts": "segmented-control",
  "Tooltip.css.ts": "tooltip",
  "Toast.css.ts": null,
  // 批 4a：文件名是驼峰、ui-sdk primitive 名是 kebab 的两个（其余七个同名，按文件名推导即可）。
  "OtpInput.css.ts": "otp-input",
  "ScrollArea.css.ts": "scroll-area",
  // 批 4a：四个纯静态 `style()` 常量（没有 ui-sdk state 变体，也没有可挂类名的 part slots）。
  "DateInput.css.ts": null,
  "TimeInput.css.ts": null,
  "ListGroup.css.ts": null,
  "Rating.css.ts": null,
  "Label.css.ts": null,
  "VisuallyHidden.css.ts": null,
  "StateDot.css.ts": null,
  "Fieldset.css.ts": null,
  "MultilineField.css.ts": null,
  "EmptyState.css.ts": null,
  "Input.css.ts": null,
  "Spinner.css.ts": null,
  "Tag.css.ts": null,
  // 共享浮层材质（菜单族与浮层的卡片 + 材质层）：只有设计变体 `size`，不吃任何 primitive 的 state / slots。
  "surface.css.ts": null,
  // 胶囊：视觉重写自上游 `Pill`（ui-sdk 没有 pill primitive）；`pressed` / `disabled` 吃 `toggle` 的 part state，
  // 消费方是 `Toggle` 与 `ToggleGroup` 里的每颗胶囊。
  "pill.css.ts": "toggle",
  // 组的排版：`orientation` 吃 `toggle-group` 的 part state（与 `toggle` 同住 `toggle/`）。
  "ToggleGroup.css.ts": "toggle-group",
  // 批 4b：文件名是驼峰、ui-sdk primitive 名是 kebab 的七个（其余九个同名，按文件名推导即可）。
  "PasswordInput.css.ts": "password-input",
  "NumberInput.css.ts": "number-input",
  "TokenInput.css.ts": "token-input",
  "ColorPicker.css.ts": "color-picker",
  "TriggerMenu.css.ts": "trigger-menu",
  // 两件走的都是 ui-sdk `button` 的 part state（`disabled` / `pending`）：`SeatButton` 是座位按钮、
  // `ListRowButton` 是整行按钮，都没有同名的 ui-sdk primitive。
  "SeatButton.css.ts": "button",
  "ListRowButton.css.ts": "button",
  // 批 4c：文件名是驼峰 / 与 primitive 名不同的五个；两件没有任何 ui-sdk primitive。
  "RadioGroup.css.ts": "radio",
  "NavigationMenu.css.ts": "navigation-menu",
  "DatePicker.css.ts": "date-picker",
  "ImageCropper.css.ts": "image-cropper",
  // 警示对话框走 ui-sdk 的 dialog（alert-dialog 与 dialog 同住 `dialog/`，part state 是 DialogState 的子集）。
  "AlertDialog.css.ts": "dialog",
  // 列表行与选项组没有 ui-sdk primitive（未读 / 选中 / 单选多选都是本包 props 驱动的 DOM 属性）。
  "ListRow.css.ts": null,
  "ChoiceGroup.css.ts": null,
};

/**
 * `.css.ts` → 它的消费方 TSX（默认同名 `<Name>.tsx`；推不出的一律登记）。
 * 共享样式（没有同名组件）登记空数组：它的消费方由 `style-adaptation` 判据看。
 */
const CSS_TSX: Readonly<Record<string, readonly string[]>> = {
  "Button.css.ts": ["Button.tsx"],
  "surface.css.ts": [],
  "pill.css.ts": ["Toggle.tsx", "ToggleGroup.tsx"],
  // 批 4c：下拉选择 / 组合框 / 自动补全的行也复用了 `Menu.css.ts` 的 `menuItemRecipe` 等。
  "Menu.css.ts": ["Menu.tsx", "Menubar.tsx", "Select.tsx", "Combobox.tsx", "Autocomplete.tsx"],
};

/**
 * 过渡期仍被 TSX import 的自有 `*.module.css`：主视觉已迁进 `.css.ts`，这些表只剩差异或待迁的外框（批 4b/4c/5 迁）。
 * 键是 `.css.ts`、值是可以继续 import 的自有表；**新迁的 `.css.ts` 不许往这里加**（条目也要被真的用到，过期即红）。
 * 批 4a 之后为空：`Menu.extra.module.css` 并进 `Menu.css.ts`、`Menubar.module.css` 换 `Menubar.css.ts`；
 * 批 4b 之后仍为空：那 16 个组件各换同名 `.css.ts`，没有留过渡差异表。
 */
const PENDING_MODULE_CSS: Readonly<Record<string, readonly string[]>> = {};

/**
 * 读一个 primitive 的 d.ts 与 js：js 取该 primitive 目录下的全部脚本（slots 定义可能拆在同目录的
 * `*-parts.js` 里，如 `listbox-root-parts.js` / `command-parts.js`）。目录名与 primitive 名不同的登记在
 * `PRIMITIVE_FILES`。
 */
async function primitiveSources(name: string): Promise<{ dts: string; js: string }> {
  const files = PRIMITIVE_FILES[name] ?? { dts: `${name}/${name}.d.ts`, dir: `${name}/` };
  const dir = new URL(files.dir, UI_SDK_COMPONENTS);
  const scripts = (await readdir(dir)).filter((entry) => entry.endsWith(".js")).sort();
  const js = (
    await Promise.all(scripts.map((entry) => readFile(new URL(entry, dir), "utf8")))
  ).join("\n");
  return { dts: await readFile(new URL(files.dts, UI_SDK_COMPONENTS), "utf8"), js };
}

/** 从 d.ts 的 `*State` 类型里抽字段名。 */
function stateFieldsOf(dts: string): readonly string[] {
  const out = new Set<string>();
  // 只认导出的 `*State`（part state 的类型；primitive 内部的 `type State` 不是 part state）。
  // 泛型参数（`MenuContentState<Payload = unknown>` / `ToggleGroupState<T extends string = string>`）照抽。
  // `=` 与 `{` 之间不跨行、不跨分号：`type XState = YState;` 这类别名不算对象字面量（要显式登记成别名的，见 ALIASED_STATE）。
  for (const matched of dts.matchAll(/type \w+State(?:<[^>\n]*?>)? = [^{;\n]*\{([^}]*)\}/gu)) {
    for (const field of (matched[1] ?? "").matchAll(/^\s{4}(\w+)\??:/gmu)) {
      out.add(field[1] ?? "");
    }
  }
  return [...out];
}

/** 从 d.ts 里抽某个具名 `*State` 类型（对象字面量）的字段名。 */
function stateFieldsOfType(dts: string, typeName: string): readonly string[] {
  const matched = new RegExp(`type ${typeName} = [^{]*\\{([^}]*)\\}`, "u").exec(dts);
  if (matched === null) return [];
  return [...(matched[1] ?? "").matchAll(/^\s{4}(\w+)\??:/gmu)].map((field) => field[1] ?? "");
}

/** 取 `{` 起配对的块正文（不含两端）；没闭合返回 `undefined`。 */
function bracedBody(text: string, open: number): string | undefined {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, index);
    }
  }
  return undefined;
}

/** 对象字面量形态的 slots 定义里，顶层 `key: slot(` 或 `key: {` 的键（跳过嵌套块）。 */
function topSlotKeys(body: string): readonly string[] {
  const slots = new Set<string>();
  let nesting = 0;
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    const top = /^"?([\w-]+)"?:\s*(?:[\w$]+\(|\{)/u.exec(trimmed);
    if (nesting === 0 && top !== null) slots.add(top[1] ?? "");
    for (const ch of line) {
      if (ch === "{") nesting += 1;
      else if (ch === "}") nesting -= 1;
    }
  }
  return [...slots];
}

/**
 * 从 js 里抽 slot 名（顶层键）。ui-sdk 的 slots 有三种写法都认：
 *   · `slots: (slot) => ({ root: slot({ … }) })` —— 对象字面量（多数 primitive 与 `*-parts.js` 里的 `xxxSlots`）；
 *   · `slots: (slot) => { const …; return { root: slot({ … }) } }` —— 块体（`pagination`）；
 *   · `function xxxSlots(slot) { … return { … } }` —— 函数声明（`color-picker`）。
 * `slots: (slot) => xxxSlots(slot)` 这种转手不抽（由被转手的定义抽）。
 */
function slotsOfPrimitive(js: string): readonly string[] {
  const slots = new Set<string>();
  for (const matched of js.matchAll(/\(slot\)\s*=>|function\s+\w+\s*\(slot\)/gu)) {
    const tail = js.slice(matched.index + matched[0].length);
    const braced = /^\s*\(?\{/u.exec(tail);
    if (braced === null) continue;
    const open = matched.index + matched[0].length + braced[0].length - 1;
    const body = bracedBody(js, open);
    if (body === undefined) continue;
    let keys = topSlotKeys(body);
    if (keys.length === 0) {
      // 块体 / 函数声明：slot 名单在 `return { … }` 的对象里。
      const ret = body.indexOf("return {");
      const retBody = ret < 0 ? undefined : bracedBody(body, body.indexOf("{", ret));
      keys = retBody === undefined ? [] : topSlotKeys(retBody);
    }
    for (const key of keys) slots.add(key);
  }
  return [...slots];
}

/** 组件目录下的 `.css.ts` 文件名。 */
async function vanillaSourceNames(): Promise<readonly string[]> {
  return (await readdir(COMPONENTS, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".css.ts"))
    .map((entry) => entry.name)
    .sort();
}

/** `.css.ts` → ui-sdk primitive 名（登记表优先；否则按文件名推导）。`null` = 不用 ui-sdk 的状态 / 槽。 */
function primitiveOf(cssFile: string): string | null {
  if (cssFile in CSS_PRIMITIVE) return CSS_PRIMITIVE[cssFile] ?? null;
  const base = cssFile.replace(/\.css\.ts$/u, "");
  return (base.split(".")[0] ?? "").toLowerCase();
}

/** 一份 `.css.ts` 用了哪些 ui-sdk state 字段（拿它的 primitive 的登记表交集）。 */
function stateVariantsOf(cssFile: string, groups: readonly string[]): readonly string[] {
  const primitive = primitiveOf(cssFile);
  if (primitive === null) return [];
  const stateFields = UI_SDK_STATE_FIELDS[primitive] ?? [];
  return groups.filter((group) => stateFields.includes(group));
}

describe("recipe ↔ ui-sdk（variants 两层：设计变体 + ui-sdk state；slots = ui-sdk slot 名）", () => {
  test("ui-sdk state 字段表与 @ui-sdk/core 的 d.ts 一致（表是抄的，d.ts 变了在这里红）", async () => {
    for (const [primitive, fields] of Object.entries(UI_SDK_STATE_FIELDS)) {
      if (primitive in ALIASED_STATE) {
        const aliased = ALIASED_STATE[primitive];
        if (aliased === undefined) throw new Error(`${primitive} 缺别名登记`);
        const { alias, source, type, omitted } = aliased;
        const { dts } = await primitiveSources(primitive);
        expect(dts, `${primitive} 的别名变了`).toContain(alias);
        const baseDts = await readFile(new URL(source, UI_SDK_DIST), "utf8");
        const baseFields = stateFieldsOfType(baseDts, type);
        expect(baseFields.length, `${source} 的 ${type} 抽不到字段`).toBeGreaterThan(0);
        const expected = baseFields.filter((field) => !omitted.includes(field));
        expect([...fields].sort(), `${primitive} 的字段表与被引用的 state 不一致`).toEqual(
          [...expected].sort(),
        );
        continue;
      }
      const { dts } = await primitiveSources(primitive);
      const declared = stateFieldsOf(dts);
      expect(declared.length, primitive).toBeGreaterThan(0);
      expect(
        fields.filter((field) => !declared.includes(field)),
        `${primitive} 的字段表过期`,
      ).toEqual([]);
      expect(
        declared.filter((field) => !fields.includes(field)),
        `${primitive} 的 d.ts 新增了 state 字段`,
      ).toEqual([]);
    }
  });

  test("primitive 登记表没有过期条目，且每个 .css.ts 都能落到一个 primitive 或显式的 null", async () => {
    const names = await vanillaSourceNames();
    expect(names.length).toBeGreaterThan(0);
    expect(Object.keys(CSS_PRIMITIVE).filter((name) => !names.includes(name))).toEqual([]);
    for (const name of names) {
      const primitive = primitiveOf(name);
      if (primitive === null) continue;
      expect(
        UI_SDK_STATE_FIELDS[primitive],
        `${name} 对应的 ui-sdk primitive ${primitive} 没登记（不用 ui-sdk 状态的件在 CSS_PRIMITIVE 里写 null）`,
      ).toBeDefined();
    }
  });

  test("每个组件 .css.ts 的 variants 键在 ui-sdk state 字段或设计变体词表里；slots ⊆ ui-sdk slot 名", async () => {
    for (const name of await vanillaSourceNames()) {
      const primitive = primitiveOf(name);
      const text = await readFile(new URL(name, COMPONENTS), "utf8");
      const info = parseRecipeSource(text);
      const allowed = [
        ...(primitive === null ? [] : (UI_SDK_STATE_FIELDS[primitive] ?? [])),
        ...DESIGN_VARIANTS,
      ];
      for (const group of Object.keys(info.variants)) {
        expect(
          allowed.includes(group),
          `${name} 的变体 ${group} 既不是 ui-sdk ${primitive ?? "（无）"} 的 state 字段，也不是设计变体（${DESIGN_VARIANTS.join(" / ")}）`,
        ).toBe(true);
      }
      if (info.multiSlot) {
        expect(primitive, `${name} 是 slotsRecipe 但没有对应的 ui-sdk primitive`).not.toBeNull();
        const { js } = await primitiveSources(primitive ?? "");
        const slots = slotsOfPrimitive(js);
        expect(slots.length, `${primitive} 没解析到 slots`).toBeGreaterThan(0);
        expect(info.slots.length, `${name} 是 slotsRecipe 但没解析到 slots`).toBeGreaterThan(0);
        for (const slot of info.slots) {
          expect(
            slots.includes(slot),
            `${name} 的 slot ${slot} 不在 ui-sdk ${primitive} 的 slots 里`,
          ).toBe(true);
        }
      }
    }
  });

  test("用了 ui-sdk state 字段的 recipe，消费方 TSX 的类名走 state 回调（`className={(state) => …}`）；谁也不 import 自有 .module.css", async () => {
    for (const name of await vanillaSourceNames()) {
      const consumers = CSS_TSX[name] ?? [name.replace(/\.css\.ts$/u, ".tsx")];
      const info = parseRecipeSource(await readFile(new URL(name, COMPONENTS), "utf8"));
      const stateVariants = stateVariantsOf(name, Object.keys(info.variants));
      const pending = PENDING_MODULE_CSS[name] ?? [];
      const stillImported = new Set<string>();
      for (const tsx of consumers) {
        const text = await readFile(new URL(tsx, COMPONENTS), "utf8");
        if (stateVariants.length > 0) {
          expect(
            text,
            `${tsx} 的 recipe 用了 ui-sdk state（${stateVariants.join(" / ")}）却没走 className 的 state 回调`,
          ).toContain("className={(state) =>");
        }
        // 样式来自同目录的 `.css.ts`（recipe / style 常量）：不 import 自有 `*.module.css`，
        // 除非是登记在案的过渡差异表（批 4 迁）。
        for (const matched of text.matchAll(/from\s+["']\.\/([\w.-]+\.module\.css)["']/gu)) {
          const file = matched[1] ?? "";
          expect(pending, `${tsx} 又 import 了自有 ${file}（主视觉应在 ${name}）`).toContain(file);
          stillImported.add(file);
        }
      }
      for (const file of pending) {
        expect(stillImported, `${name} 登记的过渡差异表 ${file} 已不再被 import`).toContain(file);
      }
    }
  });
});

/** 自有 `*.module.css` 归零的两个根（相对本文件）：本包 `src/` 与预览 app 的 `src/`。 */
const CSS_ZERO_ROOTS: readonly URL[] = [
  new URL("../../../", import.meta.url),
  new URL("../../../../../../../apps/ui-gallery/src/", import.meta.url),
];

/** 递归收集一个目录下的 `*.module.css`（返回路径末两段，失败时报得出是哪个）。 */
async function moduleCssFiles(dir: URL): Promise<readonly string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: string[] = [];
  for (const entry of entries) {
    const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
    if (entry.isDirectory()) out.push(...(await moduleCssFiles(child)));
    else if (entry.name.endsWith(".module.css")) {
      const parts = decodeURIComponent(child.pathname).split("/");
      out.push(parts.slice(-2).join("/"));
    }
  }
  return out;
}

describe("自有 *.module.css 只减不增", () => {
  test("阶段 A 基线 64 → 62（Field 与 Button.extra 已迁成 .css.ts）；批 1 迁走 8 个 → 54；批 2 迁走 2 个 → 52；批 3 迁走 7 个 → 45；批 4a 迁走 14 个 → 31；批 4b 迁走 16 个 → 15；批 4c 迁走最后 15 个 → 0；批 5 迁走布局 / 页面 / 示例 / gallery 最后 9 个：zephyr-ui 与 gallery 两个 src 没有自有 *.module.css", async () => {
    const names: string[] = [];
    for (const root of CSS_ZERO_ROOTS) names.push(...(await moduleCssFiles(root)));
    // 批 5：判据范围从组件目录扩到本包 `src/` 与 `apps/ui-gallery/src/`——两棵树的自有 `*.module.css` 归零。
    expect(names).toEqual([]);
    for (const migrated of [
      "Field.module.css",
      "Button.extra.module.css",
      "Checkbox.extra.module.css",
      "FileInput.module.css",
      "FileInput.extra.module.css",
      "HoverCard.extra.module.css",
      "Modal.extra.module.css",
      "SegmentedControl.extra.module.css",
      "Tooltip.module.css",
      "Label.module.css",
      "VisuallyHidden.module.css",
      "StateDot.module.css",
      "Fieldset.module.css",
      "MultilineField.module.css",
      "EmptyState.module.css",
      "IconButton.module.css",
      "Spinner.module.css",
      "Toggle.extra.module.css",
      "ToggleGroup.module.css",
      // 批 4a：14 个（Menu.extra 并进 Menu.css.ts；其余 13 个各换同名 .css.ts）。
      "Menu.extra.module.css",
      "Avatar.module.css",
      "Meter.module.css",
      "Rating.module.css",
      "Menubar.module.css",
      "OtpInput.module.css",
      "ListGroup.module.css",
      "ScrollArea.module.css",
      "TimeInput.module.css",
      "DateInput.module.css",
      "Tabs.module.css",
      "Slider.module.css",
      "Toolbar.module.css",
      "Progress.module.css",
      // 批 4b：16 个（Resizable / SeatButton / Collapsible / Listbox / PasswordInput / NumberInput / Tree /
      // ListRowButton / Pagination / Timeline / Accordion / TokenInput / ColorPicker / TriggerMenu / Carousel / Command）。
      "Resizable.module.css",
      "SeatButton.module.css",
      "Collapsible.module.css",
      "Listbox.module.css",
      "PasswordInput.module.css",
      "NumberInput.module.css",
      "Tree.module.css",
      "ListRowButton.module.css",
      "Pagination.module.css",
      "Timeline.module.css",
      "Accordion.module.css",
      "TokenInput.module.css",
      "ColorPicker.module.css",
      "TriggerMenu.module.css",
      "Carousel.module.css",
      "Command.module.css",
      // 批 4c：最后 15 个（Popover / RadioGroup / ListRow / Calendar / Waterfall / NavigationMenu / Select / Drawer /
      // AlertDialog / Combobox / Autocomplete / Stepper / DatePicker / ChoiceGroup / ImageCropper）。
      "Popover.module.css",
      "RadioGroup.module.css",
      "ListRow.module.css",
      "Calendar.module.css",
      "Waterfall.module.css",
      "NavigationMenu.module.css",
      "Select.module.css",
      "Drawer.module.css",
      "AlertDialog.module.css",
      "Combobox.module.css",
      "Autocomplete.module.css",
      "Stepper.module.css",
      "DatePicker.module.css",
      "ChoiceGroup.module.css",
      "ImageCropper.module.css",
      // 批 5：最后 9 个（示例共享 ×2 / 布局原语 / PageLayout / Frame / 设置壳 / 插件导航 / gallery / theming）。
      "shared.module.css",
      "layout.module.css",
      "PageLayout.module.css",
      "Frame.module.css",
      "shell.module.css",
      "plugins-section.module.css",
      "gallery.module.css",
      "theming.module.css",
    ]) {
      expect(names, `${migrated} 已迁成 .css.ts，不该再出现`).not.toContain(migrated);
    }
  });
});
