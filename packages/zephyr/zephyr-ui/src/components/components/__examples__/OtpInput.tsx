// OtpInput 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { OtpInput } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function OtpInputDemo(): ReactNode {
  const [code, setCode] = useState("");
  return (
    <GalleryDemo
      name="OtpInput"
      note="一次性口令：一格一字，真输入是盖在格子上的透明 input（键盘、粘贴与表单语义归 ui-sdk）"
      states={["default", "已填 / 当前格", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可输入">
        <OtpInput label="验证码" value={code} onChange={setCode} />
        <span data-role="gallery-echo">{code === "" ? "空" : code}</span>
      </GalleryCell>
      <GalleryCell state="已填三位">
        <OtpInput label="验证码（已填三位）" value="123" onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="disabled">
        <OtpInput label="验证码（禁用）" value="123456" disabled onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "一次性口令：一格一字的验证码输入" };

/**
 * OtpInput 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = OtpInputDemo;
