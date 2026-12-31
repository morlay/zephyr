// Switch 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Switch } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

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

export const meta = { description: "开关：两态切换，标签必填" };

/**
 * Switch 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = SwitchDemo;
