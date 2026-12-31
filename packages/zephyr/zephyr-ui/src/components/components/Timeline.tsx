// 时间线：一列带状态圆点、连接线、时间与描述的事件。
// 列表 / feed 语义（`role=list`、`role=listitem`、每项的 `data-complete` / `data-current` /
// `data-upcoming` / `data-first` / `data-last`、读屏名与 roving tabindex）由 `@ui-sdk/react/timeline`
// 绑定；`items` 与每项的 `status` 由调用方给。
// 视觉自写（上游 `ui-primitives` 没有同名件）：圆点照上游 `StateDot.module.css` 的 10px 座位内 8px 圆点
// （20% 内缩、胶囊配 `corner-shape: round`），连接线照本包 `Separator` 的 0.5px `--dsw-alias-border-l2`，
// 文字档照本包 `ListRow`（标题 14/22/500、描述 13/20 三级字色、时间 12/18 三级字色等宽数字）。

import type { ReactNode } from "react";
import {
  Timeline as UiTimeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
} from "@ui-sdk/react/timeline";
import { classes } from "../classes.ts";
import { timelineBodyStyle, timelineRecipe } from "./Timeline.css.ts";

/** 一项在时间线上的状态：已完成 / 当前 / 未到。 */
export type TimelineItemStatus = "complete" | "current" | "upcoming";

/** `Timeline` 的一项。 */
export interface TimelineItemData {
  /** 这一项的稳定值。 */
  value: string;
  /** 状态；缺省 `upcoming`。 */
  status?: TimelineItemStatus | undefined;
  /** 标题（本地化，由渲染点给）。 */
  title: string;
  /** 时间行（可省；本地化的时间文本，如 `"09:30"`）。 */
  time?: string | undefined;
  /** 补充说明（可省）。 */
  description?: string | undefined;
}

export interface TimelineProps {
  /** 按显示顺序排的条目。 */
  items: readonly TimelineItemData[];
  /** 排列方向；缺省竖排。 */
  orientation?: "vertical" | "horizontal";
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一条时间线。
 * @param props - 条目清单与排列方向。
 * @returns 时间线（每项一个状态圆点、连线与文字）。
 */
export function Timeline({ items, orientation = "vertical", className }: TimelineProps): ReactNode {
  return (
    <UiTimeline
      orientation={orientation}
      data-role="timeline"
      className={classes(timelineRecipe().root, className)}
    >
      {items.map((item) => (
        <TimelineItem
          key={item.value}
          value={item.value}
          status={item.status ?? "upcoming"}
          data-role="timeline-item"
          data-value={item.value}
          className={(state) => classes(timelineRecipe(state).item)}
        >
          <TimelineMarker className={(state) => classes(timelineRecipe(state).marker)} />
          <TimelineConnector className={(state) => classes(timelineRecipe(state).connector)} />
          <div className={timelineBodyStyle}>
            {item.time === undefined ? null : (
              <TimelineTime className={(state) => classes(timelineRecipe(state).time)}>
                {item.time}
              </TimelineTime>
            )}
            <TimelineTitle className={(state) => classes(timelineRecipe(state).title)}>
              {item.title}
            </TimelineTitle>
            {item.description === undefined ? null : (
              <TimelineDescription
                className={(state) => classes(timelineRecipe(state).description)}
              >
                {item.description}
              </TimelineDescription>
            )}
          </div>
        </TimelineItem>
      ))}
    </UiTimeline>
  );
}
