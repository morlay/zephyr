// 展示与信息族的陈列数据：Avatar / Progress / Meter / Pagination / Timeline。
import { useState, type ReactNode } from "react";
import {
  Avatar,
  Meter,
  Pagination,
  Progress,
  Timeline,
  type TimelineItemData,
} from "../../components/components/index.ts";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";

const TIMELINE_ITEMS: readonly TimelineItemData[] = [
  {
    value: "build",
    status: "complete",
    title: "构建完成",
    time: "09:10",
    description: "产物 412 KB",
  },
  {
    value: "test",
    status: "current",
    title: "跑测试",
    time: "09:20",
    description: "正在跑 12 个用例",
  },
  { value: "ship", title: "发布到预发环境", time: "09:40" },
];

/** 头像：字母回退 / 图片 / 三档尺寸。 */
function AvatarDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Avatar"
      note="圆形头像：没有照片时显示字母，三档尺寸走 data-size"
      states={["sm", "md", "lg", "图片（alt 作名字）"]}
    >
      <GalleryCell state="字母回退（三档）">
        <Avatar alt="Ada Lovelace" fallback="AL" size="sm" />
        <Avatar alt="Ada Lovelace" fallback="AL" />
        <Avatar alt="Ada Lovelace" fallback="AL" size="lg" />
      </GalleryCell>
      <GalleryCell state="图片">
        <Avatar
          src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%23777'/%3E%3C/svg%3E"
          alt="Ada Lovelace"
          fallback="AL"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 进度条：不定态 / 进行中 / 完成。 */
function ProgressDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Progress"
      note="进度条：value=null 是不定态（来回扫的一段），带数值时右侧显示百分比"
      states={["indeterminate", "progressing", "complete", "showValue"]}
    >
      <GalleryCell state="indeterminate">
        <Progress value={null} label="正在准备环境" />
      </GalleryCell>
      <GalleryCell state="progressing（带数值）">
        <Progress value={40} label="上传中" showValue />
      </GalleryCell>
      <GalleryCell state="complete">
        <Progress value={100} label="已完成" showValue />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 量值条：读数与范围。 */
function MeterDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Meter"
      note="量值条：已知范围内的读数（role=meter），min / max 自定义范围"
      states={["default", "自定义范围（0–200）", "showValue"]}
    >
      <GalleryCell state="default">
        <Meter value={30} label="磁盘占用" showValue />
      </GalleryCell>
      <GalleryCell state="自定义范围">
        <Meter value={60} min={0} max={200} label="配额（GB）" showValue />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 分页：可交互的页码与两端的禁用。 */
function PaginationDemo(): ReactNode {
  const [page, setPage] = useState(1);
  const [gapPage, setGapPage] = useState(5);
  return (
    <GalleryDemo
      name="Pagination"
      note="页码 + 上一页 / 下一页：点一项回调下一页，当前页 aria-current=page"
      states={["第一页（上一页禁用）", "中间页（带省略号）", "disabled"]}
    >
      <GalleryCell state="可切换">
        <Pagination
          page={page}
          pageCount={5}
          label="结果分页"
          previousLabel="上一页"
          nextLabel="下一页"
          onChange={setPage}
        />
        <span data-role="gallery-echo">第 {page} 页</span>
      </GalleryCell>
      <GalleryCell state="中间页（带省略号）">
        <Pagination
          page={gapPage}
          pageCount={10}
          label="结果分页（多页）"
          previousLabel="上一页"
          nextLabel="下一页"
          onChange={setGapPage}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Pagination
          page={3}
          pageCount={5}
          label="结果分页（禁用）"
          previousLabel="上一页"
          nextLabel="下一页"
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

/** 时间线：三种状态与可省的字段。 */
function TimelineDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Timeline"
      note="圆点 + 连接线 + 时间 / 标题 / 描述；状态走 data-complete / data-current / data-upcoming，最后一项由 data-last 收线"
      states={["complete", "current", "upcoming", "无描述"]}
    >
      <GalleryCell state="三种状态">
        <Timeline items={TIMELINE_ITEMS} />
      </GalleryCell>
    </GalleryDemo>
  );
}

/**
 * 展示与信息那一段的陈列数据。
 * @returns 组件名 → 卡片。
 */
export function displayDemos(): Readonly<Record<string, () => ReactNode>> {
  return {
    Avatar: () => <AvatarDemo />,
    Progress: () => <ProgressDemo />,
    Meter: () => <MeterDemo />,
    Pagination: () => <PaginationDemo />,
    Timeline: () => <TimelineDemo />,
  };
}
