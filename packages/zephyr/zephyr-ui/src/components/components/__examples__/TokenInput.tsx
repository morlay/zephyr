// TokenInput 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import type { TokenInputValue } from "@ui-sdk/react/token-input";
import { TokenInput } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

const TOKEN_VALUE: TokenInputValue = [
  "请看 ",
  { type: "mention", value: "ada", label: "Ada Lovelace" },
  " 的方案",
];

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
          className={blockStyle ?? ""}
        />
      </GalleryCell>
      <GalleryCell state="空（placeholder）">
        <TokenInput
          label="消息（空）"
          placeholder="输入内容…"
          value={[]}
          onChange={() => {}}
          className={blockStyle ?? ""}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <TokenInput
          label="消息（禁用）"
          value={TOKEN_VALUE}
          disabled
          onChange={() => {}}
          className={blockStyle ?? ""}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "令牌输入：可编辑文本里嵌原子令牌，Backspace 删令牌" };

/**
 * TokenInput 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = TokenInputDemo;
