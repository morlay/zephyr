// 表单族的陈列数据：Input / MultilineField / NumberInput / PasswordInput / Switch / SegmentedControl /
// ChoiceGroup / RadioGroup / Toggle / Checkbox / Field / Label / Separator / Fieldset / Listbox / OtpInput /
// TokenInput / TimeInput。
import { useState, type ReactNode } from "react";
import type { TokenInputValue } from "@ui-sdk/react/token-input";
import {
  Checkbox,
  ChoiceGroup,
  Field,
  Fieldset,
  Input,
  Label,
  Listbox,
  MultilineField,
  NumberInput,
  OtpInput,
  PasswordInput,
  RadioGroup,
  SegmentedControl,
  Separator,
  Switch,
  TimeInput,
  Toggle,
  TokenInput,
  type ListboxOption,
  type RadioGroupOption,
  type SegmentedControlOption,
} from "../../components/components/index.ts";
import { IconSearchOutlineRegular } from "../../components/icons/icons.tsx";
import { Row, Text } from "../../components/layouts/index.ts";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";
import css from "../gallery.module.css";

type Segment = "day" | "week" | "month" | "quarter";

const SEGMENT_OPTIONS: readonly SegmentedControlOption<Segment>[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
  { value: "month", label: "月" },
  { value: "quarter", label: "季", disabled: true, title: "季度汇总暂不可选" },
];

const ALL_DISABLED_OPTIONS: readonly SegmentedControlOption<Segment>[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
];

const SINGLE_OPTIONS = [
  { value: "a", label: "选项 A（推荐）", description: "带推荐后缀时显示推荐徽标" },
  { value: "b", label: "选项 B", description: "灰色补充说明" },
] as const;

const MULTI_OPTIONS = [
  { value: "x", label: "勾选 X" },
  { value: "y", label: "勾选 Y" },
] as const;

const RADIO_OPTIONS: readonly RadioGroupOption[] = [
  { value: "day", label: "日", description: "按天汇总" },
  { value: "week", label: "周" },
  { value: "month", label: "月", disabled: true },
];

const RADIO_ALL_DISABLED: readonly RadioGroupOption[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
];

const LISTBOX_OPTIONS: readonly ListboxOption[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
  { value: "month", label: "月", disabled: true },
];

const TOKEN_VALUE: TokenInputValue = [
  "请看 ",
  { type: "mention", value: "ada", label: "Ada Lovelace" },
  " 的方案",
];

/** 单行输入：受控值放在这里，demo 之间互不影响。 */
function InputDemo(): ReactNode {
  const [query, setQuery] = useState("");
  return (
    <GalleryDemo
      name="Input"
      note="单行输入：原生 input 属性透传 + 可选前置图标"
      states={["hover（悬停）", "focus-visible（Tab 聚焦）", "disabled", "aria-invalid（错误）"]}
    >
      <GalleryCell state="default">
        <Input placeholder="搜索会话…" aria-label="搜索会话（空）" />
      </GalleryCell>
      <GalleryCell state="带图标 / 受控">
        <Input
          icon={<IconSearchOutlineRegular />}
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          placeholder="输入关键词"
          aria-label="搜索会话"
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Input value="不可编辑的值" disabled aria-label="禁用输入" onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="aria-invalid（错误）">
        <Input value="不合法的值" aria-invalid aria-label="不合法的输入" onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 多行文本：受控值放在这里。 */
function MultilineDemo(): ReactNode {
  const [notes, setNotes] = useState("");
  return (
    <GalleryDemo
      name="MultilineField"
      note="多行文本：默认 rows=3，受控 / 自适应高度由 ui-sdk 的 textarea 行给"
      states={["hover（悬停）", "focus-visible（Tab 聚焦）", "disabled"]}
    >
      <GalleryCell state="default / 受控">
        <MultilineField
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value);
          }}
          placeholder="写点什么…"
          aria-label="备注"
          className={css.block ?? ""}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <MultilineField
          value="不可编辑"
          disabled
          aria-label="禁用多行文本"
          className={css.block ?? ""}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 开关：可点击切换。 */
function SwitchDemo(): ReactNode {
  const [autoSave, setAutoSave] = useState(true);
  return (
    <GalleryDemo
      name="Switch"
      note="两态开关：受控（checked 由调用方持有），label 必填；点击切换"
      states={["checked", "unchecked", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="checked / 可点击">
        <Switch
          checked={autoSave}
          onChange={(next) => {
            setAutoSave(next);
          }}
          label="自动保存"
        />
        <span data-role="gallery-echo">{autoSave ? "开" : "关"}</span>
      </GalleryCell>
      <GalleryCell state="unchecked">
        <Switch checked={false} onChange={() => {}} label="未打开的开关" />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Switch
          checked
          disabled
          label="锁死的开关"
          title="当前部署锁死了这个开关"
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 分段控件：可点击 / 方向键切换。 */
function SegmentedDemo(): ReactNode {
  const [segment, setSegment] = useState<Segment>("week");
  return (
    <GalleryDemo
      name="SegmentedControl"
      note="等宽分段里恰好一段选中；方向键与 roving tabindex 由 ui-sdk 绑定"
      states={["selected", "单段 disabled", "整组 disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="selected / 可切换（含单段禁用）">
        <SegmentedControl
          label="时间粒度"
          value={segment}
          options={SEGMENT_OPTIONS}
          onChange={setSegment}
        />
      </GalleryCell>
      <GalleryCell state="整组 disabled">
        <SegmentedControl
          label="时间粒度（整组禁用）"
          value="week"
          options={ALL_DISABLED_OPTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 选项组：单选 / 多选 + 自定义答案行。 */
function ChoiceDemo(): ReactNode {
  const [single, setSingle] = useState<readonly string[]>(["a"]);
  const [multi, setMulti] = useState<readonly string[]>(["x"]);
  const [custom, setCustom] = useState("");
  return (
    <GalleryDemo
      name="ChoiceGroup"
      note="单选（序号方块）/ 多选（勾选框）；可带推荐徽标与自定义答案行"
      states={["selected", "disabled"]}
    >
      <GalleryCell state="单选 / 选中 + 推荐徽标">
        <ChoiceGroup
          options={SINGLE_OPTIONS}
          value={single}
          onChange={setSingle}
          recommendedLabel="推荐"
        />
      </GalleryCell>
      <GalleryCell state="多选 / 自定义答案行">
        <ChoiceGroup
          options={MULTI_OPTIONS}
          value={multi}
          onChange={setMulti}
          multiple
          custom={{
            value: custom,
            placeholder: "输入你的答案",
            label: "自定义答案",
            onChange: setCustom,
          }}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <ChoiceGroup options={SINGLE_OPTIONS} value={["b"]} onChange={() => {}} disabled />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 字段组：题头 → 控件的间距由它给。 */
function FieldsetDemo(): ReactNode {
  const [multi, setMulti] = useState<readonly string[]>(["x"]);
  const [value, setValue] = useState("");
  return (
    <GalleryDemo
      name="Fieldset"
      note="fieldset + legend 语义；题头到控件的间距只由它的 gap 给"
      states={["带 legend", "无 legend"]}
    >
      <GalleryCell state="带 legend + 选项组">
        <Fieldset legend="选择一个模式" className={css.block}>
          <ChoiceGroup options={MULTI_OPTIONS} value={multi} onChange={setMulti} multiple />
        </Fieldset>
      </GalleryCell>
      <GalleryCell state="无 legend + 输入框">
        <Fieldset className={css.block}>
          <Input
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
            }}
            placeholder="无题头的输入"
            aria-label="无题头输入"
          />
        </Fieldset>
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 数字输入：步进按钮与范围。 */
function NumberInputDemo(): ReactNode {
  const [retries, setRetries] = useState<number | null>(2);
  return (
    <GalleryDemo
      name="NumberInput"
      note="数字输入：输入框 + 上下步进；按住连发、上下键与范围由 ui-sdk 绑定"
      states={["default", "到上界（max）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可点击（0–5，步长 1）">
        <NumberInput
          value={retries}
          onChange={setRetries}
          label="重试次数"
          incrementLabel="加一档"
          decrementLabel="减一档"
          min={0}
          max={5}
        />
        <span data-role="gallery-echo">{retries === null ? "空" : String(retries)}</span>
      </GalleryCell>
      <GalleryCell state="到上界">
        <NumberInput
          value={5}
          onChange={() => {}}
          label="重试次数（到上界）"
          incrementLabel="加一档（到上界）"
          decrementLabel="减一档（到上界）"
          min={0}
          max={5}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <NumberInput
          value={2}
          onChange={() => {}}
          disabled
          label="锁死的数字输入"
          incrementLabel="加一档（禁用）"
          decrementLabel="减一档（禁用）"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 密码输入：尾部按钮切明文 / 密文。 */
function PasswordInputDemo(): ReactNode {
  const [secret, setSecret] = useState("");
  return (
    <GalleryDemo
      name="PasswordInput"
      note="密码输入：尾部按钮切换明文 / 密文（aria-pressed 跟着变），点它时焦点留在输入框"
      states={["default", "明文（切换后）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换">
        <PasswordInput
          value={secret}
          onChange={setSecret}
          label="口令"
          showLabel="显示密码"
          hideLabel="隐藏密码"
          placeholder="输入口令"
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <PasswordInput
          value="secret"
          onChange={() => {}}
          disabled
          label="锁死的口令"
          showLabel="显示密码（禁用）"
          hideLabel="隐藏密码（禁用）"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 列表框：始终可见的选项列表。 */
function ListboxDemo(): ReactNode {
  const [granularity, setGranularity] = useState("week");
  return (
    <GalleryDemo
      name="Listbox"
      note="始终可见的选项列表：方向键、roving tabindex 与表单语义由 `@ui-sdk/react/listbox` 绑定"
      states={["selected", "单项 disabled", "整组 disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换（含单项禁用）">
        <Listbox
          label="时间粒度"
          value={granularity}
          options={LISTBOX_OPTIONS}
          onChange={(next) => {
            if (next !== null) setGranularity(next);
          }}
        />
      </GalleryCell>
      <GalleryCell state="整组 disabled">
        <Listbox
          label="时间粒度（整组禁用）"
          value="week"
          options={LISTBOX_OPTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 一次性口令：一格一字。 */
function OtpInputDemo(): ReactNode {
  const [code, setCode] = useState("");
  return (
    <GalleryDemo
      name="OtpInput"
      note="一次性口令：一格一字，真输入是盖在格子上的透明 input（键盘、粘贴与表单语义归 ui-sdk）"
      states={["default", "已填 / 当前格", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可输入">
        <OtpInput label="验证码" value={code} onChange={setCode} />
        <span data-role="gallery-echo">{code === "" ? "空" : code}</span>
      </GalleryCell>
      <GalleryCell state="已填三位">
        <OtpInput label="验证码（已填三位）" value="123" onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="disabled">
        <OtpInput label="验证码（禁用）" value="123456" disabled onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 令牌输入：可编辑文本里嵌原子令牌。 */
function TokenInputDemo(): ReactNode {
  const [value, setValue] = useState<TokenInputValue>(TOKEN_VALUE);
  return (
    <GalleryDemo
      name="TokenInput"
      note="令牌输入：文本里嵌原子令牌（chip），Backspace 删令牌、粘贴与撤销由 ui-sdk 绑定"
      states={["带令牌", "空（placeholder）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="带令牌（可编辑）">
        <TokenInput
          label="消息"
          placeholder="输入内容…"
          value={value}
          onChange={setValue}
          className={css.block ?? ""}
        />
      </GalleryCell>
      <GalleryCell state="空（placeholder）">
        <TokenInput
          label="消息（空）"
          placeholder="输入内容…"
          value={[]}
          onChange={() => {}}
          className={css.block ?? ""}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <TokenInput
          label="消息（禁用）"
          value={TOKEN_VALUE}
          disabled
          onChange={() => {}}
          className={css.block ?? ""}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 时间输入：时分（可选秒）分段输入。 */
function TimeInputDemo(): ReactNode {
  const [time, setTime] = useState<string | null>("14:30");
  return (
    <GalleryDemo
      name="TimeInput"
      note="时间输入：时分两段（可选秒），方向键与数字键入按段走位，范围与制式归 ui-sdk"
      states={["default", "带秒", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可输入（24 小时制）">
        <TimeInput label="开会时间" value={time} hourCycle={24} onChange={setTime} />
        <span data-role="gallery-echo">{time ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="带秒（granularity=second）">
        <TimeInput
          label="开会时间（带秒）"
          value="09:05:30"
          granularity="second"
          hourCycle={24}
          onChange={() => {}}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <TimeInput
          label="开会时间（禁用）"
          value="14:30"
          hourCycle={24}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 单选组：圆点选项行。 */
function RadioGroupDemo(): ReactNode {
  const [granularity, setGranularity] = useState("week");
  return (
    <GalleryDemo
      name="RadioGroup"
      note="单选：选项行 + 圆点，行可带灰色描述；方向键与 roving tabindex 由 ui-sdk 绑定"
      states={["selected", "单选项 disabled", "整组 disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换（含单选项禁用）">
        <RadioGroup
          label="时间粒度"
          value={granularity}
          options={RADIO_OPTIONS}
          onChange={setGranularity}
        />
      </GalleryCell>
      <GalleryCell state="整组 disabled">
        <RadioGroup
          label="时间粒度（整组禁用）"
          value="week"
          options={RADIO_ALL_DISABLED}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 可选中胶囊：按下 / 未按下。 */
function ToggleDemo(): ReactNode {
  const [unread, setUnread] = useState(true);
  const [pinned, setPinned] = useState(false);
  return (
    <GalleryDemo
      name="Toggle"
      note="可选中胶囊：按下态是 aria-pressed + data-pressed（上游 Pill 用 .active 类）"
      states={["pressed", "unpressed", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可点击">
        <Toggle pressed={unread} label="仅看未读" onChange={setUnread} />
        <Toggle pressed={pinned} label="只看置顶" onChange={setPinned} />
      </GalleryCell>
      <GalleryCell state="未按下">
        <Toggle pressed={false} label="含已归档" onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Toggle pressed={false} disabled label="锁死的胶囊" onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 勾选：勾选 / 未勾 / 不确定态。 */
function CheckboxDemo(): ReactNode {
  const [remember, setRemember] = useState(true);
  return (
    <GalleryDemo
      name="Checkbox"
      note="受控勾选：label 必填（可见文本 + 无障碍名），三态含 indeterminate"
      states={["checked", "unchecked", "indeterminate", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可点击">
        <Checkbox checked={remember} label="记住这次选择" onChange={setRemember} />
        <span data-role="gallery-echo">{remember ? "已勾选" : "未勾选"}</span>
      </GalleryCell>
      <GalleryCell state="未勾选">
        <Checkbox checked={false} label="不同步到其它会话" onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="indeterminate（部分勾选）">
        <Checkbox checked={false} indeterminate label="全选（部分）" onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Checkbox checked disabled label="锁死的勾选" onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 字段：标签 + 控件 + 描述 / 错误。 */
function FieldDemo(): ReactNode {
  const [model, setModel] = useState("");
  return (
    <GalleryDemo
      name="Field"
      note="标签 + 控件 + 描述 / 错误：for / aria-describedby / aria-invalid / disabled 由 @ui-sdk/react/field 写"
      states={["default", "带描述", "错误（invalid）", "disabled"]}
    >
      <GalleryCell state="标签 + 描述">
        <Field label="模型" description="用于补全的模型名" className={css.block}>
          <Input
            aria-label="模型"
            value={model}
            onChange={(event) => {
              setModel(event.target.value);
            }}
            placeholder="例如 deepseek-chat"
          />
        </Field>
      </GalleryCell>
      <GalleryCell state="错误（invalid）">
        <Field label="密钥" error="密钥不能为空" className={css.block}>
          <Input aria-label="密钥" placeholder="sk-…" onChange={() => {}} aria-invalid />
        </Field>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Field label="模型" description="当前部署锁死了这个字段" disabled className={css.block}>
          <Input aria-label="模型（禁用）" value="deepseek-chat" onChange={() => {}} />
        </Field>
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 标签：dsh 的 label 语义。 */
function LabelDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Label"
      note="标签：13px / 20px / 500 主字色；for 指向控件（点它激活控件）"
      states={["与控件关联"]}
    >
      <GalleryCell state="标签 + 输入框">
        <Label htmlFor="gallery-label-input">会话标题</Label>
        <Input id="gallery-label-input" placeholder="未命名会话" onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 分隔线：水平 / 竖直 / 纯装饰。 */
function SeparatorDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Separator"
      note="分隔线：0.5px 的 --dsw-alias-border-l2；decorative 只把 role 置 none（视觉不变）"
      states={["horizontal", "vertical", "decorative"]}
    >
      <GalleryCell state="horizontal">
        <div className={css.block}>
          <Text size="sm">上半块</Text>
          <Separator />
          <Text size="sm">下半块</Text>
        </div>
      </GalleryCell>
      <GalleryCell state="vertical">
        <Row gap={8} align="center">
          <Text size="sm">左</Text>
          <Separator orientation="vertical" />
          <Text size="sm">右</Text>
        </Row>
      </GalleryCell>
      <GalleryCell state="decorative（读屏跳过）">
        <div className={css.block}>
          <Separator decorative />
        </div>
      </GalleryCell>
    </GalleryDemo>
  );
}

/**
 * 表单族那一段的陈列数据。
 * @returns 组件名 → 卡片。
 */
export function fieldsDemos(): Readonly<Record<string, () => ReactNode>> {
  return {
    Input: InputDemo,
    MultilineField: MultilineDemo,
    NumberInput: NumberInputDemo,
    PasswordInput: PasswordInputDemo,
    Switch: SwitchDemo,
    SegmentedControl: SegmentedDemo,
    ChoiceGroup: ChoiceDemo,
    RadioGroup: RadioGroupDemo,
    Listbox: ListboxDemo,
    OtpInput: OtpInputDemo,
    TokenInput: TokenInputDemo,
    TimeInput: TimeInputDemo,
    Toggle: ToggleDemo,
    Checkbox: CheckboxDemo,
    Field: FieldDemo,
    Label: LabelDemo,
    Separator: SeparatorDemo,
    Fieldset: FieldsetDemo,
  };
}
