// ListRow 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { ListGroup, ListRow, Text } from "@morlay/zephyr-ui";

import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

function ListRowsDemo(): ReactNode {
  const [expanded, setExpanded] = useState(false);
  return (
    <ListGroup title="收件箱" meta="3 条" className={blockStyle}>
      <ListRow title="新回复：设计评审" summary="来自 设计组" meta="2 分钟前" unread />
      <ListRow title="当前选中的会话" summary="摘要" meta="昨天" selected />
      <ListRow
        title="可展开的行"
        summary={expanded ? "已展开" : "点击行头展开"}
        meta="刚刚"
        expandable
        expanded={expanded}
        onToggle={() => {
          setExpanded(!expanded);
        }}
      >
        <Text size="sm" tone="secondary">
          展开后的正文：这条行头是按钮（aria-expanded 跟着变）。
        </Text>
      </ListRow>
    </ListGroup>
  );
}

export const meta = { description: "列表行：行头（标记 + 标题 + 副文案）与可展开的正文" };

/**
 * ListRow 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="ListRow"
      note="列表行：未读 / 选中 / 可展开；展开与否由调用方持有"
      states={["default", "unread", "selected", "expandable（点击行头）"]}
    >
      <GalleryCell state="四态（可交互展开）">
        <ListRowsDemo />
      </GalleryCell>
    </GalleryDemo>
  );
};
