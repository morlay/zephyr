// Combobox 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Combobox } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const COMBOBOX_OPTIONS = [
  { value: "cn", label: "中国" },
  { value: "jp", label: "日本" },
  { value: "kr", label: "韩国", disabled: true },
];

function ComboboxDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("cn");
  return (
    <GalleryDemo
      name="Combobox"
      note="可打字的输入框：打字过滤、点一项选中、尾部按钮展开 / 收起"
      states={["selected", "未选", "无匹配（empty）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换">
        <Combobox
          label="地区"
          toggleLabel="展开地区列表"
          emptyLabel="没有匹配的地区"
          placeholder="选一个地区"
          value={value}
          options={COMBOBOX_OPTIONS}
          onChange={setValue}
        />
        <span data-role="gallery-echo">{value ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="未选">
        <Combobox
          label="地区（未选）"
          toggleLabel="展开地区列表（未选）"
          emptyLabel="没有匹配的地区"
          placeholder="选一个地区"
          value={null}
          options={COMBOBOX_OPTIONS}
          onChange={() => {}}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Combobox
          label="地区（禁用）"
          toggleLabel="展开地区列表（禁用）"
          emptyLabel="没有匹配的地区"
          value="cn"
          options={COMBOBOX_OPTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "组合框：输入框可打字筛选的下拉选择" };

/**
 * Combobox 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <ComboboxDemo />;
};
