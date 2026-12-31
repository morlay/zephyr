// Autocomplete 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Autocomplete } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const SUGGESTIONS = ["深度求索", "深度学习的书", "深度工作"];

function AutocompleteDemo(): ReactNode {
  const [text, setText] = useState("");
  return (
    <GalleryDemo
      name="Autocomplete"
      note="文本即值：建议随输入过滤（匹配片段用 business 蓝文字标出），点一条把文本填成它"
      states={["default", "已填文本", "无匹配（empty）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可打字">
        <Autocomplete
          label="搜索关键词"
          toggleLabel="展开建议"
          emptyLabel="没有匹配的建议"
          placeholder="输入关键词…"
          value={text}
          suggestions={SUGGESTIONS}
          onChange={setText}
        />
        <span data-role="gallery-echo">{text === "" ? "空" : text}</span>
      </GalleryCell>
      <GalleryCell state="已填文本">
        <Autocomplete
          label="搜索关键词（已填）"
          toggleLabel="展开建议（已填）"
          emptyLabel="没有匹配的建议"
          value="深度"
          suggestions={SUGGESTIONS}
          onChange={() => {}}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Autocomplete
          label="搜索关键词（禁用）"
          toggleLabel="展开建议（禁用）"
          emptyLabel="没有匹配的建议"
          value=""
          suggestions={SUGGESTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "自动补全输入：边打字边列候选，键盘走位选中" };

/**
 * Autocomplete 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <AutocompleteDemo />;
};
