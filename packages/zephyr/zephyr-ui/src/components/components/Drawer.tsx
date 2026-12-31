// 抽屉：从一条边滑出来的面板（标题 / 描述 / 正文 / 关闭按钮）。
// 开关、焦点陷阱与归还、Escape、点遮罩、贴边滑动与物理都由 `@ui-sdk/react/drawer` 绑定；卡片在它自己的
// 全屏视口里，位置与 translate 也归 ui-sdk（`data-side` 给物理边），本包只给尺寸、材质与圆角。
// 视觉在 `Drawer.css.ts`（slotsRecipe 的 `side` 变体吃 drawer content part state）；遮罩只铺 `background.overlay`
// （上游 `--dsw-mask-blur` 值是 `none`）。

import type { ReactNode } from "react";
import {
  Drawer as UiDrawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/react/drawer";
import { classes } from "../classes.ts";
import { drawerActionsStyle, drawerBodyStyle, drawerRecipe } from "./Drawer.css.ts";

/** 抽屉从哪条边滑出来。 */
export type DrawerSide = "left" | "right" | "top" | "bottom";

export interface DrawerProps {
  /** 抽屉是不是开着；控件完全受控。 */
  open: boolean;
  /** 请求的开合状态（Escape、点遮罩、关闭按钮都走这里）。 */
  onOpenChange: (next: boolean) => void;
  /** 从哪条边出来；缺省右侧。 */
  side?: DrawerSide;
  /** 触发器内容；不传就不画触发器。 */
  trigger?: ReactNode;
  /** 触发器的无障碍名（省略时用可见文案）。 */
  triggerLabel?: string | undefined;
  /** 抽屉标题（同时是它的无障碍名）。 */
  title: string;
  /** 标题下的一句说明（可省）。 */
  description?: string | undefined;
  /** 抽屉正文（可省）。 */
  children?: ReactNode;
  /** 关闭按钮的文案（本地化，由渲染点给）。 */
  closeLabel: string;
  /** 摆放用的额外类（落在卡片上）。 */
  className?: string | undefined;
}

/**
 * 画一只抽屉（关闭时只留触发器）。
 * @param props - 开关、边、标题 / 说明 / 正文、触发器与关闭按钮文案。
 * @returns 触发器、遮罩与（打开时的）卡片。
 */
export function Drawer({
  open,
  onOpenChange,
  side = "right",
  trigger,
  triggerLabel,
  title,
  description,
  children,
  closeLabel,
  className,
}: DrawerProps): ReactNode {
  return (
    <UiDrawer
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
      }}
      side={side}
    >
      {trigger === undefined ? null : (
        <DrawerTrigger
          data-role="drawer-trigger"
          className={drawerRecipe().trigger}
          {...(triggerLabel === undefined ? {} : { "aria-label": triggerLabel })}
        >
          {trigger}
        </DrawerTrigger>
      )}
      <DrawerBackdrop data-role="drawer-backdrop" className={drawerRecipe().backdrop} />
      <DrawerContent
        data-role="drawer"
        className={(state) => classes(drawerRecipe({ side: state.side }).content, className)}
      >
        <DrawerTitle className={drawerRecipe().title}>{title}</DrawerTitle>
        {description === undefined ? null : (
          <DrawerDescription className={drawerRecipe().description}>
            {description}
          </DrawerDescription>
        )}
        {children === undefined ? null : <div className={drawerBodyStyle}>{children}</div>}
        <div className={drawerActionsStyle}>
          <DrawerClose data-role="drawer-close" className={drawerRecipe().close}>
            {closeLabel}
          </DrawerClose>
        </div>
      </DrawerContent>
    </UiDrawer>
  );
}
