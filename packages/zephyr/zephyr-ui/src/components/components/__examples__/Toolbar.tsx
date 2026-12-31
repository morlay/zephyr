// Toolbar 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Toolbar, type ToolbarItem } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const TOOLBAR_ITEMS: readonly ToolbarItem[] = [
  { kind: "button", value: "bold", label: "加粗" },
  { kind: "button", value: "italic", label: "斜体" },
  { kind: "separator", value: "sep-1" },
  { kind: "button", value: "link", label: "链接" },
  { kind: "button", value: "code", label: "代码（禁用）", disabled: true },
];

function ToolbarDemo(): ReactNode {
  const [last, setLast] = useState("");
  return (
    <GalleryDemo
      name="Toolbar"
      note="一排可走位的控件：一个 tab 停点，方向键在控件间移动"
      states={["horizontal", "vertical", "disabled（整条）", "按下回调"]}
    >
      <GalleryCell state="horizontal">
        <Toolbar
          label="文本工具"
          items={TOOLBAR_ITEMS}
          onAction={(value) => {
            setLast(value);
          }}
        />
        <span data-role="gallery-echo">{last === "" ? "未按" : `按了 ${last}`}</span>
      </GalleryCell>
      <GalleryCell state="vertical">
        <Toolbar label="文本工具（竖排）" items={TOOLBAR_ITEMS} orientation="vertical" />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Toolbar label="文本工具（禁用）" items={TOOLBAR_ITEMS} disabled />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "工具栏：一排可走位的控件，方向键在控件间移动" };

/**
 * Toolbar 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <ToolbarDemo />;
};
