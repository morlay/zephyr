// 选择与调整族的陈列数据：Calendar / DateInput / DatePicker / ColorPicker / Slider / Rating /
// FileInput / ImageCropper / Resizable。
import { useState, type ReactNode } from "react";
import {
  Calendar,
  ColorPicker,
  DateInput,
  DatePicker,
  FileInput,
  ImageCropper,
  Rating,
  Resizable,
  Slider,
  type ResizablePanelData,
} from "../../components/components/index.ts";
import { Text } from "../../components/layouts/index.ts";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";
import css from "../gallery.module.css";

/** 一张 64×64 的 SVG 图（data URL；真实浏览器里能加载，happy-dom 不加载）。 */
const SAMPLE_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%23708ca8'/%3E%3Ccircle cx='32' cy='32' r='18' fill='%23e8c07d'/%3E%3C/svg%3E";

const CALENDAR_LABELS = {
  previousLabel: "上一月",
  nextLabel: "下一月",
} as const;

const DATE_PICKER_LABELS = {
  triggerLabel: "打开日历",
  previousLabel: "上一月",
  nextLabel: "下一月",
} as const;

const COLOR_LABELS = {
  label: "饱和度与明度",
  hueLabel: "色相",
  inputLabel: "颜色值",
} as const;

const FILE_LABELS = {
  label: "把文件拖到这里",
  triggerLabel: "选择文件",
  removeLabel: "移除",
} as const;

const CROPPER_LABELS = {
  zoomLabel: "缩放",
  rotateLabel: "旋转",
  flipLabel: "翻转",
} as const;

const PANELS: readonly ResizablePanelData[] = [
  {
    id: "gallery-nav",
    defaultSize: 30,
    minSize: 20,
    children: (
      <Text size="sm" tone="secondary">
        导航栏
      </Text>
    ),
  },
  {
    id: "gallery-main",
    children: (
      <Text size="sm" tone="secondary">
        正文（拖中间的把手调宽窄）
      </Text>
    ),
  },
];

/** 日历：可切换选中日期。 */
function CalendarDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("2026-03-14");
  return (
    <GalleryDemo
      name="Calendar"
      note="点一天选中、方向键走位、上一月 / 下一月翻页（月历是 role=grid）"
      states={["selected", "today（主色字）", "outside（外月三级字色）", "disabled"]}
    >
      <GalleryCell state="可交互">
        <Calendar
          value={value}
          onChange={setValue}
          label="发布日期"
          locale="zh-CN"
          {...CALENDAR_LABELS}
        />
        <span data-role="gallery-echo">{value ?? "未选"}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Calendar
          value="2026-03-14"
          onChange={() => {}}
          label="发布日期（禁用）"
          locale="zh-CN"
          disabled
          {...CALENDAR_LABELS}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 日期输入：年 / 月 / 日分段。 */
function DateInputDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("2026-03-14");
  return (
    <GalleryDemo
      name="DateInput"
      note="分段输入：方向键与数字键入按段走位（每段是 spinbutton），整值随表单提交"
      states={["filled", "empty（data-empty）", "disabled"]}
    >
      <GalleryCell state="可输入">
        <DateInput value={value} onChange={setValue} label="开始日期" locale="zh-CN" />
        <span data-role="gallery-echo">{value ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="empty">
        <DateInput value={null} onChange={() => {}} label="开始日期（空）" locale="zh-CN" />
      </GalleryCell>
      <GalleryCell state="disabled">
        <DateInput
          value="2026-03-14"
          onChange={() => {}}
          label="开始日期（禁用）"
          locale="zh-CN"
          disabled
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 日期选择：文本框 + 浮层日历。 */
function DatePickerDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("2026-03-14");
  return (
    <GalleryDemo
      name="DatePicker"
      note="点日历按钮打开浮层日历（popover 定位归 ui-sdk），点一天或直接打字都行"
      states={["selected", "empty（placeholder）", "disabled"]}
    >
      <GalleryCell state="可切换">
        <DatePicker
          value={value}
          onChange={setValue}
          label="截止日期"
          placeholder="选一个日期"
          locale="zh-CN"
          {...DATE_PICKER_LABELS}
        />
        <span data-role="gallery-echo">{value ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="empty（placeholder）">
        <DatePicker
          value={null}
          onChange={() => {}}
          label="截止日期（空）"
          placeholder="选一个日期"
          locale="zh-CN"
          {...DATE_PICKER_LABELS}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <DatePicker
          value="2026-03-14"
          onChange={() => {}}
          label="截止日期（禁用）"
          locale="zh-CN"
          disabled
          {...DATE_PICKER_LABELS}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 颜色选择：色域 + 色相滑块 + 文本框。 */
function ColorPickerDemo(): ReactNode {
  const [value, setValue] = useState("hsl(210 80% 50%)");
  return (
    <GalleryDemo
      name="ColorPicker"
      note="拖色域取饱和度 / 明度，拖色相滑块换色，也可以在文本框里敲颜色后回车"
      states={["default", "disabled"]}
    >
      <GalleryCell state="可调整">
        <ColorPicker value={value} onChange={setValue} {...COLOR_LABELS} />
        <span data-role="gallery-echo">{value}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <ColorPicker value={value} onChange={() => {}} disabled {...COLOR_LABELS} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 滑块：单值。 */
function SliderDemo(): ReactNode {
  const [value, setValue] = useState(3);
  return (
    <GalleryDemo
      name="Slider"
      note="单值滑块：拖动或方向键步进（focus 在那个原生 range 上）"
      states={["default", "showValue", "disabled"]}
    >
      <GalleryCell state="可拖动">
        <Slider value={value} onChange={setValue} min={0} max={10} label="并发数" showValue />
        <span data-role="gallery-echo">{value}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Slider
          value={3}
          onChange={() => {}}
          min={0}
          max={10}
          label="并发数（禁用）"
          disabled
          showValue
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 评分：一排星。 */
function RatingDemo(): ReactNode {
  const [value, setValue] = useState(3);
  return (
    <GalleryDemo
      name="Rating"
      note="点第 n 颗给 n 分；悬停预览与方向键走位归 ui-sdk（只读时根换成 role=img）"
      states={["filled", "empty", "readOnly", "disabled"]}
    >
      <GalleryCell state="可打分">
        <Rating value={value} onChange={setValue} label="满意度" />
        <span data-role="gallery-echo">{value}</span>
      </GalleryCell>
      <GalleryCell state="readOnly">
        <Rating value={4} onChange={() => {}} label="满意度（只读）" readOnly />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Rating value={2} onChange={() => {}} label="满意度（禁用）" disabled />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 文件输入：拖放区 + 列表。 */
function FileInputDemo(): ReactNode {
  const [files, setFiles] = useState<readonly File[]>([]);
  return (
    <GalleryDemo
      name="FileInput"
      note="拖放区带上游 DropZone 的卡片（1.5px 虚线、radius-lg）；选完文件在下面列出来，行尾能移除"
      states={["empty", "listed（有文件）", "disabled"]}
    >
      <GalleryCell state="可交互">
        <FileInput value={files} onChange={setFiles} multiple {...FILE_LABELS} />
        <span data-role="gallery-echo">{files.length === 0 ? "空" : files.length + " 个文件"}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <FileInput value={[]} onChange={() => {}} disabled {...FILE_LABELS} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 图片裁剪：视口 + 裁剪框 + 控件行。 */
function ImageCropperDemo(): ReactNode {
  return (
    <GalleryDemo
      name="ImageCropper"
      note="裁剪框可拖可缩放（8 个把手），三分线在拖动时出现；下面是缩放滑块与旋转 / 翻转"
      states={["loading（裁剪框 hidden）", "ready（图片加载后）", "disabled"]}
    >
      <GalleryCell state="可裁剪">
        <ImageCropper src={SAMPLE_IMAGE} label="裁剪区域" {...CROPPER_LABELS} />
      </GalleryCell>
      <GalleryCell state="disabled">
        <ImageCropper src={SAMPLE_IMAGE} label="裁剪区域（禁用）" disabled {...CROPPER_LABELS} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 可调分栏：两格 + 中间的把手。 */
function ResizableDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Resizable"
      note="拖中间的把手调宽窄（也支持方向键与 Enter 收合）；面板尺寸由 ui-sdk 的内联样式给"
      states={["horizontal", "vertical", "disabled"]}
    >
      <GalleryCell state="horizontal">
        <div className={css.block}>
          <Resizable panels={PANELS} orientation="horizontal" />
        </div>
      </GalleryCell>
      <GalleryCell state="vertical">
        <div className={css.block}>
          <Resizable panels={PANELS} orientation="vertical" />
        </div>
      </GalleryCell>
      <GalleryCell state="disabled">
        <div className={css.block}>
          <Resizable panels={PANELS} disabled />
        </div>
      </GalleryCell>
    </GalleryDemo>
  );
}

/**
 * 选择与调整那一段的陈列数据。
 * @returns 组件名 → 卡片。
 */
export function pickersDemos(): Readonly<Record<string, () => ReactNode>> {
  return {
    Calendar: () => <CalendarDemo />,
    DateInput: () => <DateInputDemo />,
    DatePicker: () => <DatePickerDemo />,
    ColorPicker: () => <ColorPickerDemo />,
    Slider: () => <SliderDemo />,
    Rating: () => <RatingDemo />,
    FileInput: () => <FileInputDemo />,
    ImageCropper: () => <ImageCropperDemo />,
    Resizable: () => <ResizableDemo />,
  };
}
