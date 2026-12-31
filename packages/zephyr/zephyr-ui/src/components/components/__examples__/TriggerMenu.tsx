// TriggerMenu 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { TriggerMenu, type TriggerMenuProps } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const TRIGGERS: TriggerMenuProps["triggers"] = [
  {
    char: "@",
    items: [
      { value: "ada", label: "Ada Lovelace" },
      { value: "grace", label: "Grace Hopper" },
      { value: "kofi", label: "Kofi Mensah" },
    ],
  },
  { char: "/", boundary: "start", items: ["away", "remind", "status"] },
];

function TriggerMenuDemo(): ReactNode {
  const [text, setText] = useState("");
  return (
    <GalleryDemo
      name="TriggerMenu"
      note="在输入框里打 @ 或 / 出建议；键盘在字段里走位、Enter 插入（浮层归 ui-sdk）"
      states={["idle", "open（打触发词）", "empty"]}
    >
      <GalleryCell state="可交互">
        <TriggerMenu
          triggers={TRIGGERS}
          label="消息"
          placeholder="输入 @ 提及成员，/ 调命令…"
          value={text}
          onValueChange={setText}
        />
        <span data-role="gallery-echo">{text === "" ? "空" : text}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "触发菜单：在文本里打触发词，列出可插入的建议" };

/**
 * TriggerMenu 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <TriggerMenuDemo />;
};
