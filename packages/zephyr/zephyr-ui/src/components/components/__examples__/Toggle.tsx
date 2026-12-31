// Toggle 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Toggle } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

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

export const meta = { description: "可选中胶囊：按一下切换按下 / 抬起" };

/**
 * Toggle 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = ToggleDemo;
