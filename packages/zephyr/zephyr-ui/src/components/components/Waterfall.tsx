// 瀑布图：共享一条时间轴的 span 行（可展开折叠），每行一支落在时间轴上的条。
// 行、层级、展开折叠、选中、时间轴的刻度与每行的 `--waterfall-start` / `--waterfall-size` 都由
// `@ui-sdk/react/waterfall` 绑定；本包只画行头与条（条的位置读 ui-sdk 写的变量）。
// 视觉在 `Waterfall.css.ts`（slotsRecipe，变体吃 ui-sdk `waterfall` 的行 part state）。

import type { ReactNode } from "react";
import {
  visibleWaterfallRows,
  Waterfall as UiWaterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallIndicator,
  WaterfallRow,
  WaterfallRowHeader,
  type WaterfallDataItem,
} from "@ui-sdk/react/waterfall";
import { classes } from "../classes.ts";
import { ChevronRight } from "../icons/icons.tsx";
import {
  waterfallNameHeaderStyle,
  waterfallRecipe,
  waterfallRowLabelStyle,
  waterfallSpacerStyle,
  waterfallTimelineHeaderStyle,
  waterfallTimelineLabelStyle,
} from "./Waterfall.css.ts";

/** 瀑布图里的一段 span（毫秒）。 */
export interface WaterfallItem {
  /** 这一段的稳定值。 */
  value: string;
  /** 行上的名字（本地化，由渲染点给）。 */
  label: string;
  /** 起点（毫秒，从时间轴原点算）。 */
  start: number;
  /** 时长（毫秒）。 */
  duration: number;
  /** 这段里更细的段（可省）。 */
  children?: readonly WaterfallItem[] | undefined;
}

export interface WaterfallProps {
  /** 瀑布图的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 全部 span（含折叠着的子段）。 */
  items: readonly WaterfallItem[];
  /** 时间轴的范围（毫秒）；缺省按 span 的起止算。 */
  range?: readonly [number, number] | undefined;
  /** 展开着的分支值；控件完全受控。 */
  expanded?: readonly string[] | undefined;
  /** 请求的展开集合。 */
  onExpandedChange?: (next: readonly string[]) => void;
  /** 当前选中的 span；`null` 表示没选。控件完全受控。 */
  value?: string | null | undefined;
  /** 请求的选中项。 */
  onValueChange?: (next: string | null) => void;
  /** 名称列的列头（本地化，由渲染点给）。 */
  nameLabel: string;
  /** 时间轴列的列头（本地化，由渲染点给）。 */
  timelineLabel: string;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 本包的 span 落成 ui-sdk 的数据（`readonly` 数组转成它要的可变数组）。
 * @param items - 本包的 span。
 * @returns ui-sdk 的 span 数据。
 */
function waterfallDataOf(items: readonly WaterfallItem[]): WaterfallDataItem[] {
  return items.map((item) => ({
    value: item.value,
    label: item.label,
    start: item.start,
    duration: item.duration,
    ...(item.children === undefined ? {} : { children: waterfallDataOf(item.children) }),
  }));
}

/**
 * 画一张瀑布图。
 * @param props - 无障碍名、span 清单、时间范围、展开 / 选中状态与两个列头。
 * @returns 列头行与（可见的）span 行。
 */
export function Waterfall({
  label,
  items,
  range,
  expanded,
  onExpandedChange,
  value,
  onValueChange,
  nameLabel,
  timelineLabel,
  className,
}: WaterfallProps): ReactNode {
  const data = waterfallDataOf(items);
  const open = expanded === undefined ? [] : [...expanded];
  const rows = visibleWaterfallRows(data, open);
  return (
    <UiWaterfall
      aria-label={label}
      items={data}
      {...(range === undefined ? {} : { range: [range[0], range[1]] })}
      {...(expanded === undefined ? {} : { expanded: open })}
      {...(onExpandedChange === undefined
        ? {}
        : {
            onExpandedChange: (next) => {
              onExpandedChange(next);
            },
          })}
      {...(value === undefined ? {} : { value })}
      {...(onValueChange === undefined
        ? {}
        : {
            onValueChange: (next) => {
              onValueChange(next);
            },
          })}
      data-role="waterfall"
      className={classes(waterfallRecipe().root, className)}
    >
      <WaterfallHeaderRow className={waterfallRecipe()["header-row"]}>
        <WaterfallColumnHeader className={waterfallNameHeaderStyle}>
          {nameLabel}
        </WaterfallColumnHeader>
        <WaterfallColumnHeader className={waterfallTimelineHeaderStyle}>
          <span className={waterfallTimelineLabelStyle}>{timelineLabel}</span>
          <WaterfallAxis className={waterfallRecipe().axis} />
        </WaterfallColumnHeader>
      </WaterfallHeaderRow>
      {rows.map((row) => (
        <WaterfallRow
          key={row.item.value}
          value={row.item.value}
          data-role="waterfall-row"
          data-value={row.item.value}
          className={(state) => waterfallRecipe({ selected: state.selected }).row}
        >
          <WaterfallRowHeader className={waterfallRecipe()["row-header"]}>
            {row.item.children === undefined ? (
              <span aria-hidden="true" className={waterfallSpacerStyle} />
            ) : (
              <WaterfallIndicator
                className={(state) => waterfallRecipe({ expanded: state.expanded }).indicator}
              >
                <ChevronRight size={12} strokeWidth={1.5} aria-hidden="true" />
              </WaterfallIndicator>
            )}
            <span className={waterfallRowLabelStyle}>{row.item.label}</span>
          </WaterfallRowHeader>
          <WaterfallBar className={waterfallRecipe().bar} />
        </WaterfallRow>
      ))}
    </UiWaterfall>
  );
}
