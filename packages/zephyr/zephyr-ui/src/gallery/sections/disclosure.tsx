// 折叠与气泡族的陈列数据：Accordion / Collapsible / Popover / HoverCard。
import { useState, type ReactNode } from "react";
import {
  Accordion,
  Collapsible,
  HoverCard,
  Popover,
  type AccordionItemData,
} from "../../components/components/index.ts";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";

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

/** 折叠面板组：一次展开一项与任意多项。 */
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

/** 可折叠块：关着与展开。 */
function CollapsibleDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(true);
  return (
    <GalleryDemo
      name="Collapsible"
      note="一行触发器 + 一个折叠体：点触发器开合"
      states={["closed", "open", "disabled"]}
    >
      <GalleryCell state="可交互">
        <Collapsible open={open} onOpenChange={setOpen} trigger="高级选项">
          <span>折叠体：超时 30 秒、重试 2 次。</span>
        </Collapsible>
      </GalleryCell>
      <GalleryCell state="open（初始展开）">
        <Collapsible open={opened} onOpenChange={setOpened} trigger="已展开的块">
          <span>折叠体：一进来就看得见。</span>
        </Collapsible>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Collapsible open={false} onOpenChange={() => {}} trigger="禁用的块" disabled>
          <span>不该看到</span>
        </Collapsible>
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 弹出卡片：点触发按钮打开，关闭按钮收起。 */
function PopoverDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <GalleryDemo
      name="Popover"
      note="点触发按钮打开浮层卡片（popover 定位归 ui-sdk）；关闭按钮、Escape 与外部点击都收起"
      states={["closed（初始）", "open（点击打开）", "disabled"]}
    >
      <GalleryCell state="可交互">
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger="筛选"
          triggerLabel="打开筛选条件"
          title="筛选条件"
          description="按状态过滤当前列表"
          closeLabel="关闭筛选条件"
        >
          <span>正文：只显示未读、且属于当前工作区的会话。</span>
        </Popover>
        <span data-role="gallery-echo">{open ? "打开" : "关着"}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Popover open={false} onOpenChange={() => {}} trigger="筛选（禁用）" disabled>
          <span>正文</span>
        </Popover>
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 悬停卡：悬停或聚焦触发按钮弹出预览卡。 */
function HoverCardDemo(): ReactNode {
  return (
    <GalleryDemo
      name="HoverCard"
      note="指针或键盘焦点停在触发按钮上弹出卡片（delay 600ms）；禁用时不弹"
      states={["hover / focus-visible", "disabled"]}
    >
      <GalleryCell state="悬停 / 聚焦触发器">
        <HoverCard trigger="@ada" triggerLabel="Ada Lovelace 的资料">
          <span>Ada Lovelace：第一个程序员。</span>
        </HoverCard>
      </GalleryCell>
      <GalleryCell state="disabled">
        <HoverCard trigger="@grace" disabled>
          <span>不该弹出</span>
        </HoverCard>
      </GalleryCell>
    </GalleryDemo>
  );
}

/**
 * 折叠与气泡那一段的陈列数据。
 * @returns 组件名 → 卡片。
 */
export function disclosureDemos(): Readonly<Record<string, () => ReactNode>> {
  return {
    Accordion: () => <AccordionDemo />,
    Collapsible: () => <CollapsibleDemo />,
    Popover: () => <PopoverDemo />,
    HoverCard: () => <HoverCardDemo />,
  };
}
