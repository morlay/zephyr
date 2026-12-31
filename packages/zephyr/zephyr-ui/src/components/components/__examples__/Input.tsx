// Input 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Input } from "@morlay/zephyr-ui";
import { Search } from "lucide-react";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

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
          icon={<Search size={16} strokeWidth={1.5} aria-hidden="true" />}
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

export const meta = { description: "单行输入框：搜索框、行内表单那一档" };

/**
 * Input 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = InputDemo;
