// Field 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Field, Input } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

function FieldDemo(): ReactNode {
  const [model, setModel] = useState("");
  return (
    <GalleryDemo
      name="Field"
      note="标签 + 控件 + 描述 / 错误：for / aria-describedby / aria-invalid / disabled 由 @ui-sdk/react/field 写"
      states={["default", "带描述", "错误（invalid）", "disabled"]}
    >
      <GalleryCell state="标签 + 描述">
        <Field label="模型" description="用于补全的模型名" className={blockStyle}>
          <Input
            aria-label="模型"
            value={model}
            onChange={(event) => {
              setModel(event.target.value);
            }}
            placeholder="例如 deepseek-chat"
          />
        </Field>
      </GalleryCell>
      <GalleryCell state="错误（invalid）">
        <Field label="密钥" error="密钥不能为空" className={blockStyle}>
          <Input aria-label="密钥" placeholder="sk-…" onChange={() => {}} aria-invalid />
        </Field>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Field label="模型" description="当前部署锁死了这个字段" disabled className={blockStyle}>
          <Input aria-label="模型（禁用）" value="deepseek-chat" onChange={() => {}} />
        </Field>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "字段：标签 + 控件 + 描述 + 错误文案的一列，关联自动绑定" };

/**
 * Field 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = FieldDemo;
