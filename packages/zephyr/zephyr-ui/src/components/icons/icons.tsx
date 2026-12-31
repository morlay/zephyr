// 产品图标：15 个字形，几何数据取自 lucide（ISC 许可，https://lucide.dev —— `dist/esm/icons/<kebab>.mjs` 的
// `node`），**内联在本文件**：运行时不再依赖 lucide 包，也不产生逐图标的模块请求（一个模块带走全部字形）。
// 许可与归属原文见同目录的 `LICENSE-lucide.txt`（ISC；Copyright (c) Lucide Icons and Contributors）。
//
// 新增图标：在 lucide 的 `dist/esm/icons/<kebab>.mjs` 里取 `__iconData.node`（`[tag, attrs][]`）抄进
// `GLYPHS`，再在文件尾导出同名组件（导出名与 lucide 的组件名一致；业务包从 `@morlay/zephyr-ui` 根出口取）。
//
// 调用点约定：装饰性图标显式给 `size`（各处默认：Archive 20、Chevron* 14、其余 16）、`strokeWidth={1.5}`
// （24 视框下在 16px 渲染约 1px 细线）、`aria-hidden="true"`；颜色跟 `currentColor`。

import { createElement, type ReactNode, type SVGProps } from "react";

/** 一个 SVG 子元素：`[标签, 属性]`。 */
type GlyphChild = readonly [tag: string, attrs: Readonly<Record<string, string>>];

/** 一个字形：名字进 `data-icon`（`lucide-<name>`），`children` 是它的子元素。 */
interface Glyph {
  readonly name: string;
  readonly children: readonly GlyphChild[];
}

/** 图标组件的 props（与 lucide 的用法对齐：`size` / `strokeWidth` / `className`，其余 SVG 属性透传）。 */
export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "children" | "ref"> {
  /** 渲染边长（CSS px）；缺省 24（调用点都显式给）。 */
  size?: number | string;
  /** 描边宽度（24 视框）；缺省 1.5。 */
  strokeWidth?: number | string;
}

/** 字形表（lucide 1.98.0，ISC）：导出名 → 图标数据。 */
const GLYPHS = {
  Archive: {
    name: "archive",
    children: [
      ["rect", { width: "20", height: "5", x: "2", y: "3", rx: "1", key: "1wp1u1" }],
      ["path", { d: "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8", key: "1s80jp" }],
      ["path", { d: "M10 12h4", key: "a56b0p" }],
    ],
  },
  Bot: {
    name: "bot",
    children: [
      ["path", { d: "M12 8V4H8", key: "hb8ula" }],
      ["rect", { width: "16", height: "12", x: "4", y: "8", rx: "2", key: "enze0r" }],
      ["path", { d: "M2 14h2", key: "vft8re" }],
      ["path", { d: "M20 14h2", key: "4cs60a" }],
      ["path", { d: "M15 13v2", key: "1xurst" }],
      ["path", { d: "M9 13v2", key: "rq6x2g" }],
    ],
  },
  Check: {
    name: "check",
    children: [["path", { d: "M20 6 9 17l-5-5", key: "1gmf2c" }]],
  },
  ChevronDown: {
    name: "chevron-down",
    children: [["path", { d: "m6 9 6 6 6-6", key: "qrunsl" }]],
  },
  ChevronLeft: {
    name: "chevron-left",
    children: [["path", { d: "m15 18-6-6 6-6", key: "1wnfg3" }]],
  },
  ChevronRight: {
    name: "chevron-right",
    children: [["path", { d: "m9 18 6-6-6-6", key: "mthhwq" }]],
  },
  Eye: {
    name: "eye",
    children: [
      [
        "path",
        {
          d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
          key: "1nclc0",
        },
      ],
      ["circle", { cx: "12", cy: "12", r: "3", key: "1v7zrd" }],
    ],
  },
  EyeOff: {
    name: "eye-off",
    children: [
      [
        "path",
        {
          d: "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49",
          key: "sschsj",
        },
      ],
      ["path", { d: "M14.084 14.158a3 3 0 0 1-4.242-4.242", key: "151rxh" }],
      [
        "path",
        {
          d: "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
          key: "13bj9a",
        },
      ],
      ["path", { d: "m2 2 20 20", key: "1ooewy" }],
    ],
  },
  Pencil: {
    name: "pencil",
    children: [
      [
        "path",
        {
          d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
          key: "1a8usu",
        },
      ],
      ["path", { d: "m15 5 4 4", key: "1mk7zo" }],
    ],
  },
  RefreshCw: {
    name: "refresh-cw",
    children: [
      ["path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8", key: "v9h5vc" }],
      ["path", { d: "M21 3v5h-5", key: "1q7to0" }],
      ["path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16", key: "3uifl3" }],
      ["path", { d: "M8 16H3v5", key: "1cv678" }],
    ],
  },
  Search: {
    name: "search",
    children: [
      ["path", { d: "m21 21-4.34-4.34", key: "14j7rj" }],
      ["circle", { cx: "11", cy: "11", r: "8", key: "4ej97u" }],
    ],
  },
  Settings: {
    name: "settings",
    children: [
      [
        "path",
        {
          d: "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915",
          key: "1i5ecw",
        },
      ],
      ["circle", { cx: "12", cy: "12", r: "3", key: "1v7zrd" }],
    ],
  },
  TriangleAlert: {
    name: "triangle-exclamation-point",
    children: [
      [
        "path",
        {
          d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
          key: "wmoenq",
        },
      ],
      ["path", { d: "M12 9v4", key: "juzpu7" }],
      ["path", { d: "M12 17h.01", key: "p32p05" }],
    ],
  },
  Upload: {
    name: "upload",
    children: [
      ["path", { d: "M12 3v12", key: "1x0j5s" }],
      ["path", { d: "m17 8-5-5-5 5", key: "7q97r8" }],
      ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", key: "ih7n3h" }],
    ],
  },
  X: {
    name: "x",
    children: [
      ["path", { d: "M18 6 6 18", key: "1bl5f8" }],
      ["path", { d: "m6 6 12 12", key: "d8bk6v" }],
    ],
  },
} satisfies Record<string, Glyph>;

/**
 * 一个字形一个组件：svg 外壳固定（24 视框、`currentColor` 描边、圆头圆角），子元素从字形表来。
 * `aria-hidden` 缺省 true（装饰性图标），调用点可经 props 覆盖。
 * @param glyph - 图标数据。
 * @returns 图标组件。
 */
function iconOf(glyph: Glyph): (props: IconProps) => ReactNode {
  return function Icon({ size = 24, strokeWidth = 1.5, className, ...rest }: IconProps): ReactNode {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
        data-icon={`lucide-${glyph.name}`}
        {...rest}
      >
        {glyph.children.map(([tag, attrs]) => createElement(tag, { ...attrs }))}
      </svg>
    );
  };
}

/** 归档（对话管理页的 nav 图标）。 */
export const Archive = iconOf(GLYPHS.Archive);

/** 模式 / 预设座位上的那个图标。 */
export const Bot = iconOf(GLYPHS.Bot);

/** 菜单里当前选中的那一行尾部的勾。 */
export const Check = iconOf(GLYPHS.Check);

/** 可展开座位的尾箭头。 */
export const ChevronDown = iconOf(GLYPHS.ChevronDown);

/** 分页的上一页、往左的步进。 */
export const ChevronLeft = iconOf(GLYPHS.ChevronLeft);

/** 分页的下一页、往右的步进。 */
export const ChevronRight = iconOf(GLYPHS.ChevronRight);

/** 密码输入里「显示密码」那一态的切换按钮。 */
export const Eye = iconOf(GLYPHS.Eye);

/** 密码输入里「隐藏密码」那一态的切换按钮。 */
export const EyeOff = iconOf(GLYPHS.EyeOff);

/** 编辑动作。 */
export const Pencil = iconOf(GLYPHS.Pencil);

/** 重试 / 刷新动作。 */
export const RefreshCw = iconOf(GLYPHS.RefreshCw);

/** 搜索框与搜索动作。 */
export const Search = iconOf(GLYPHS.Search);

/** 设置入口的齿轮。 */
export const Settings = iconOf(GLYPHS.Settings);

/** 警告档的弹窗标题图标。 */
export const TriangleAlert = iconOf(GLYPHS.TriangleAlert);

/** 文件输入的拖放区与选择按钮。 */
export const Upload = iconOf(GLYPHS.Upload);

/** 关闭 / 清空那一类动作。 */
export const X = iconOf(GLYPHS.X);
