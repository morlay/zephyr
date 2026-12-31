// SelectCheckbox 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { SelectCheckbox } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function SelectCheckboxDemo(): ReactNode {
  const [checked, setChecked] = useState(false);
  return (
    <GalleryDemo
      name="SelectCheckbox"
      note="列表头那一格「全选本页」：包 Checkbox + 身份位 data-role=select-checkbox，回调不带目标值"
      states={["未选", "已选", "indeterminate（部分选中）", "disabled"]}
    >
      <GalleryCell state="可点击">
        <SelectCheckbox
          label="全选本页"
          checked={checked}
          onChange={() => {
            setChecked((previous) => !previous);
          }}
        />
        <span data-role="gallery-echo">{checked ? "已全选" : "未全选"}</span>
      </GalleryCell>
      <GalleryCell state="已选">
        <SelectCheckbox label="全选本页" checked onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="indeterminate（部分选中）">
        <SelectCheckbox label="全选本页" checked={false} indeterminate onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="disabled">
        <SelectCheckbox label="全选本页" checked={false} disabled onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "列表的全选复选框：包 Checkbox，另起 select-checkbox 身份位" };

/**
 * SelectCheckbox 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = SelectCheckboxDemo;
