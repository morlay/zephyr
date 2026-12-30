// 内容与状态类的陈列数据：Tag / StateDot / Spinner / ListGroup / ListRow / EmptyState / VisuallyHidden。
import { useState, type ReactNode } from "react";
import {
  Button,
  EmptyState,
  ListGroup,
  ListRow,
  Spinner,
  StateDot,
  Tag,
  VisuallyHidden,
  type StateDotState,
  type TagTone,
} from "../../components/components/index.ts";
import { Stack, Text } from "../../components/layouts/index.ts";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";
import css from "../gallery.module.css";

const TAG_TONES: readonly TagTone[] = [
  "outline",
  "solid",
  "neutral",
  "quiet",
  "success",
  "info",
  "warning",
  "danger",
];

const DOT_STATES: readonly StateDotState[] = ["done", "warning", "error", "idle"];

/** 列表分组：行里的可展开行能真展开。 */
function ListRowsDemo(): ReactNode {
  const [expanded, setExpanded] = useState(false);
  return (
    <ListGroup title="收件箱" meta="3 条" className={css.block}>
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

/**
 * 内容与状态那一段的陈列数据。
 * @returns 组件名 → 卡片。
 */
export function contentDemos(): Readonly<Record<string, () => ReactNode>> {
  return {
    Tag: () => (
      <GalleryDemo name="Tag" note="只读胶囊：八档配色（data-tone 落 DOM）" states={TAG_TONES}>
        <GalleryCell state="八档 tone">
          {TAG_TONES.map((tone) => (
            <Tag key={tone} tone={tone}>
              {tone}
            </Tag>
          ))}
        </GalleryCell>
      </GalleryDemo>
    ),

    StateDot: () => (
      <GalleryDemo
        name="StateDot"
        note="状态点：10px 槽位里 6px 实心圆，非交互（aria-hidden）"
        states={DOT_STATES}
      >
        <GalleryCell state="四档语义色">
          {DOT_STATES.map((state) => (
            <StateDot key={state} state={state} />
          ))}
        </GalleryCell>
        <GalleryCell state="size=16">
          {DOT_STATES.map((state) => (
            <StateDot key={state} state={state} size={16} />
          ))}
        </GalleryCell>
      </GalleryDemo>
    ),

    Spinner: () => (
      <GalleryDemo name="Spinner" note="加载指示：role=status + 无障碍名" states={["loading"]}>
        <GalleryCell state="default">
          <Spinner label="正在加载" />
          <Text size="sm" tone="secondary">
            正在加载…
          </Text>
        </GalleryCell>
      </GalleryDemo>
    ),

    ListGroup: () => (
      <GalleryDemo
        name="ListGroup"
        note="带框列表分组：可省的分组头（小标题 + 计数）"
        states={["带分组头", "无分组头"]}
      >
        <GalleryCell state="带分组头 + 行（可交互展开）">
          <ListRowsDemo />
        </GalleryCell>
        <GalleryCell state="无分组头">
          <ListGroup className={css.block}>
            <ListRow title="没有分组头的行" meta="刚刚" />
          </ListGroup>
        </GalleryCell>
      </GalleryDemo>
    ),

    ListRow: () => (
      <GalleryDemo
        name="ListRow"
        note="列表行：未读 / 选中 / 可展开；展开与否由调用方持有"
        states={["default", "unread", "selected", "expandable（点击行头）"]}
      >
        <GalleryCell state="四态（可交互展开）">
          <ListRowsDemo />
        </GalleryCell>
      </GalleryDemo>
    ),

    EmptyState: () => (
      <GalleryDemo
        name="EmptyState"
        note="空态：居中提示（可带说明与动作）"
        states={["default", "带动作"]}
      >
        <GalleryCell state="title + description">
          <EmptyState title="没有通知" description="新的消息会出现在这里" />
        </GalleryCell>
        <GalleryCell state="带动作">
          <EmptyState
            title="还没有会话"
            description="新建一个会话开始使用"
            action={
              <Button variant="outline" size="sm">
                新建会话
              </Button>
            }
          />
        </GalleryCell>
      </GalleryDemo>
    ),

    VisuallyHidden: () => (
      <GalleryDemo
        name="VisuallyHidden"
        note="屏幕阅读器可读、视觉不占位（图标按钮旁的状态说明用它）"
        states={["与可见文本并用"]}
      >
        <GalleryCell state="可见文本 + 隐藏说明">
          <Stack gap={2}>
            <Text size="sm">保存成功</Text>
            <VisuallyHidden>已保存到本地，共 3 处改动</VisuallyHidden>
          </Stack>
        </GalleryCell>
      </GalleryDemo>
    ),
  };
}
