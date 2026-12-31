// Accordion 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Accordion, type AccordionItemData } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const ACCORDION_ITEMS: readonly AccordionItemData[] = [
  {
    value: "billing",
    title: "计费说明",
    content: <span>按会话的 token 用量计费，账单每小时汇总一次。</span>,
  },
  {
    value: "limits",
    title: "配额上限",
    content: <span>每个工作区默认 20 个并发会话，超出后排队。</span>,
  },
  {
    value: "archive",
    title: "归档策略（不可用）",
    content: <span>这一项被禁用。</span>,
    disabled: true,
  },
];

function AccordionDemo(): ReactNode {
  const [single, setSingle] = useState<readonly string[]>(["billing"]);
  const [multi, setMulti] = useState<readonly string[]>(["billing", "limits"]);
  return (
    <GalleryDemo
      name="Accordion"
      note="折叠面板组：点行头展开 / 收起，禁用的项点不动"
      states={["open（一项）", "multiple（两项同时展开）", "disabled 项"]}
    >
      <GalleryCell state="一次一项（可交互）">
        <Accordion items={ACCORDION_ITEMS} value={single} onChange={setSingle} />
      </GalleryCell>
      <GalleryCell state="multiple（两项同时展开）">
        <Accordion items={ACCORDION_ITEMS} value={multi} onChange={setMulti} multiple />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "折叠面板：一组可展开的条目，一次展开一个或任意多个" };

/**
 * Accordion 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <AccordionDemo />;
};
