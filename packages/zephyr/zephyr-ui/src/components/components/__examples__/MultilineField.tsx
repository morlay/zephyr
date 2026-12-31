// MultilineField 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { MultilineField } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

function MultilineDemo(): ReactNode {
  const [notes, setNotes] = useState("");
  return (
    <GalleryDemo
      name="MultilineField"
      note="多行文本：默认 rows=3，受控 / 自适应高度由 ui-sdk 的 textarea 行给"
      states={["hover（悬停）", "focus-visible（Tab 聚焦）", "disabled"]}
    >
      <GalleryCell state="default / 受控">
        <MultilineField
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value);
          }}
          placeholder="写点什么…"
          aria-label="备注"
          className={blockStyle ?? ""}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <MultilineField
          value="不可编辑"
          disabled
          aria-label="禁用多行文本"
          className={blockStyle ?? ""}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "多行文本：可自适应高度的多行输入框" };

/**
 * MultilineField 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = MultilineDemo;
