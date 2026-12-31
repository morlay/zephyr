// Command 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Command, type CommandEntry } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

const COMMANDS: readonly CommandEntry[] = [
  { value: "new-chat", label: "新建会话", shortcut: "mod+n" },
  { value: "archive", label: "归档会话" },
  { value: "delete", label: "删除会话", disabled: true },
];

function CommandDemo(): ReactNode {
  const [last, setLast] = useState("");
  return (
    <GalleryDemo
      name="Command"
      note="搜索框 + 指令列表：打字过滤（不匹配的行挂 hidden）、上下键走位、Enter 或点击执行"
      states={["default", "正在跑（data-pending）", "无匹配（empty）", "disabled 指令"]}
    >
      <GalleryCell state="可交互">
        <Command
          label="搜索指令"
          emptyLabel="没有匹配的指令"
          placeholder="输入指令名…"
          commands={COMMANDS}
          onAction={setLast}
          className={blockStyle ?? ""}
        />
        <span data-role="gallery-echo">{last === "" ? "未执行" : last}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "指令面板：搜索框 + 始终打开的指令列表，打字过滤、方向键走位" };

/**
 * Command 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <CommandDemo />;
};
