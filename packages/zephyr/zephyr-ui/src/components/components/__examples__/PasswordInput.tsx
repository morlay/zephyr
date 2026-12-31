// PasswordInput 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { PasswordInput } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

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

export const meta = { description: "密码输入：输入框加尾部「显示 / 隐藏密码」按钮" };

/**
 * PasswordInput 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = PasswordInputDemo;
