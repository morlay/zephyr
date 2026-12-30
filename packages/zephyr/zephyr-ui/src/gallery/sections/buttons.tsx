// 按钮族的陈列数据：Button / IconButton / SeatButton / ListRowButton。
//
// 组件清单不在这里：`GalleryPage` 从组件 barrel 自动收集名字，这里只给每件的状态矩阵（demo 数据）。
import type { ReactNode } from "react";
import {
  Button,
  IconButton,
  ListRowButton,
  SeatButton,
} from "../../components/components/index.ts";
import {
  IconChevronDownOutlineRegular,
  IconSearchOutlineRegular,
  IconSettingsOutlineMedium,
} from "../../components/icons/icons.tsx";
import { GalleryCell, GalleryDemo } from "../GalleryDemo.tsx";
import css from "../gallery.module.css";

/** pending 保持时长（毫秒）：点击后在 `aria-busy` / `data-pending` 上停这么久。 */
const PENDING_MS = 1500;

/**
 * 点击后返回一个 1.5 秒才 settle 的 Promise：ui-sdk 的按钮在这段期间是 pending 态。
 * @returns 1.5 秒后完成的 Promise。
 */
function pending(): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, PENDING_MS);
  });
}

/**
 * 按钮族那一段的陈列数据。
 * @returns 组件名 → 卡片。
 */
export function buttonsDemos(): Readonly<Record<string, () => ReactNode>> {
  return {
    Button: () => (
      <GalleryDemo
        name="Button"
        note="variant × size × tone；hover / focus-visible 直接操作"
        states={["hover（悬停）", "focus-visible（Tab 聚焦）", "pending（点击触发）"]}
      >
        <GalleryCell state="default（四档 variant）">
          <Button variant="primary">主要</Button>
          <Button variant="ghost">幽灵</Button>
          <Button variant="outline">描边</Button>
          <Button variant="toolbar">工具条</Button>
        </GalleryCell>
        <GalleryCell state="size=sm / 带图标">
          <Button variant="primary" size="sm">
            小号
          </Button>
          <Button variant="outline" size="sm" icon={<IconSearchOutlineRegular />}>
            带图标
          </Button>
        </GalleryCell>
        <GalleryCell state="tone=danger">
          <Button variant="primary" tone="danger">
            删除
          </Button>
          <Button variant="ghost" tone="danger">
            移除
          </Button>
        </GalleryCell>
        <GalleryCell state="disabled">
          <Button variant="primary" disabled>
            禁用
          </Button>
          <Button variant="outline" disabled>
            禁用
          </Button>
        </GalleryCell>
        <GalleryCell state="aria-disabled（focusableWhenDisabled）">
          <Button variant="primary" disabled focusableWhenDisabled>
            可聚焦禁用
          </Button>
          <Button variant="outline" disabled focusableWhenDisabled>
            可聚焦禁用
          </Button>
        </GalleryCell>
        <GalleryCell state="pending（点击后 1.5 秒）">
          <Button variant="primary" onClick={pending}>
            点击进入 pending
          </Button>
        </GalleryCell>
      </GalleryDemo>
    ),

    IconButton: () => (
      <GalleryDemo
        name="IconButton"
        note="只有图标，label 是唯一的无障碍名"
        states={["hover（悬停）", "focus-visible（Tab 聚焦）"]}
      >
        <GalleryCell state="default">
          <IconButton label="搜索">
            <IconSearchOutlineRegular />
          </IconButton>
          <IconButton label="设置">
            <IconSettingsOutlineMedium />
          </IconButton>
        </GalleryCell>
        <GalleryCell state="disabled">
          <IconButton label="搜索（禁用）" disabled>
            <IconSearchOutlineRegular />
          </IconButton>
        </GalleryCell>
        <GalleryCell state="aria-disabled（focusableWhenDisabled）">
          <IconButton label="设置（可聚焦禁用）" disabled focusableWhenDisabled>
            <IconSettingsOutlineMedium />
          </IconButton>
        </GalleryCell>
      </GalleryDemo>
    ),

    SeatButton: () => (
      <GalleryDemo
        name="SeatButton"
        note="工具行里的座位：图标 + 文本 + 可选箭头；expanded 保持底色"
        states={["default", "expanded", "disabled", "aria-disabled（focusableWhenDisabled）"]}
      >
        <GalleryCell state="default">
          <SeatButton icon={<IconSettingsOutlineMedium />} label="默认座位" />
        </GalleryCell>
        <GalleryCell state="expanded">
          <SeatButton
            icon={<IconSettingsOutlineMedium />}
            label="展开座位"
            expanded
            aria-expanded
            chevron={<IconChevronDownOutlineRegular />}
          />
        </GalleryCell>
        <GalleryCell state="disabled">
          <SeatButton icon={<IconSettingsOutlineMedium />} label="禁用座位" disabled />
        </GalleryCell>
        <GalleryCell state="aria-disabled（focusableWhenDisabled）">
          <SeatButton
            icon={<IconSettingsOutlineMedium />}
            label="可聚焦禁用座位"
            disabled
            focusableWhenDisabled
          />
        </GalleryCell>
      </GalleryDemo>
    ),

    ListRowButton: () => (
      <GalleryDemo
        name="ListRowButton"
        note="整行按钮：card（卡片行）/ panel（面板行）两档"
        states={[
          "hover（悬停）",
          "focus-visible（Tab 聚焦）",
          "disabled",
          "aria-disabled（focusableWhenDisabled）",
        ]}
      >
        <GalleryCell state="card">
          <ListRowButton
            variant="card"
            icon={<IconSearchOutlineRegular />}
            meta="2 分钟前"
            className={css.block}
          >
            卡片里的列表行
          </ListRowButton>
        </GalleryCell>
        <GalleryCell state="panel">
          <ListRowButton
            variant="panel"
            icon={<IconSettingsOutlineMedium />}
            meta={<IconChevronDownOutlineRegular />}
            className={css.block}
          >
            面板里的行按钮
          </ListRowButton>
        </GalleryCell>
        <GalleryCell state="disabled">
          <ListRowButton variant="card" disabled className={css.block}>
            禁用行
          </ListRowButton>
        </GalleryCell>
        <GalleryCell state="aria-disabled（focusableWhenDisabled）">
          <ListRowButton variant="card" disabled focusableWhenDisabled className={css.block}>
            可聚焦禁用行
          </ListRowButton>
        </GalleryCell>
      </GalleryDemo>
    ),
  };
}
