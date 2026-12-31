// 弹出卡片：点触发器打开一张浮层卡片（标题 / 描述 / 正文 / 关闭按钮）。
// 开关、焦点进出、Escape、外部点击与「内容挂在 top layer」都由 `@ui-sdk/react/popover` 绑定，坐标归 ui-sdk；
// `open` 由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名件）：卡片材质复用 `surface.css.ts` 的 `surfaceRecipe` /
// `surfaceMaterialStyle`（与 Menu / Select 同一份），内距与文字档在 `Popover.css.ts` 的 `popoverRecipe`
// （variants 吃 ui-sdk `popover` 的 part state：`disabled` / `open`）。

import type { ReactNode } from "react";
import {
  Popover as UiPopover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { classes } from "../classes.ts";
import { IconCloseOutlineRegular } from "../icons/icons.tsx";
import { popoverBodyStyle, popoverRecipe } from "./Popover.css.ts";
import { surfaceMaterialStyle, surfaceRecipe } from "./surface.css.ts";

/** 卡片偏好靠哪一侧（缺省由 ui-sdk 按空位挑）。 */
export type PopoverSide = "top" | "right" | "bottom" | "left";

/** 卡片与锚点的对齐档。 */
export type PopoverAlign = "start" | "center" | "end";

export interface PopoverProps {
  /** 是否打开；控件完全受控。 */
  open: boolean;
  /** 请求的开合状态（点触发器、Escape、外部点击都走这里）。 */
  onOpenChange: (next: boolean) => void;
  /** 触发按钮里的内容。 */
  trigger: ReactNode;
  /** 触发按钮的无障碍名；省略时用可见文案。 */
  triggerLabel?: string | undefined;
  /** 卡片标题（可省）。 */
  title?: string | undefined;
  /** 卡片描述（可省）。 */
  description?: string | undefined;
  /** 卡片正文（可省）。 */
  children?: ReactNode;
  /** 关闭按钮的无障碍名；不传就不画关闭按钮。 */
  closeLabel?: string | undefined;
  /** 卡片偏好靠哪一侧。 */
  side?: PopoverSide | undefined;
  /** 卡片与锚点的对齐档。 */
  align?: PopoverAlign | undefined;
  /** 是否拒绝打开。 */
  disabled?: boolean;
  /** 摆放用的额外类（落在触发按钮上）。 */
  className?: string | undefined;
}

/**
 * 画一张弹出卡片（触发按钮 + 浮层卡片）。
 * @param props - 开合状态、回调、触发内容与卡片内容。
 * @returns 触发按钮与（打开时的）浮层卡片。
 */
export function Popover({
  open,
  onOpenChange,
  trigger,
  triggerLabel,
  title,
  description,
  children,
  closeLabel,
  side,
  align,
  disabled = false,
  className,
}: PopoverProps): ReactNode {
  return (
    <UiPopover
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        data-role="popover-trigger"
        className={(state) =>
          classes(popoverRecipe({ open: state.open, disabled: state.disabled }).trigger, className)
        }
        {...(triggerLabel === undefined ? {} : { "aria-label": triggerLabel })}
      >
        {trigger}
      </PopoverTrigger>
      <PopoverContent
        data-role="popover-content"
        className={classes(surfaceRecipe(), popoverRecipe().content)}
        {...(side === undefined ? {} : { side })}
        {...(align === undefined ? {} : { align })}
      >
        <div aria-hidden="true" className={surfaceMaterialStyle} />
        {title === undefined ? null : (
          <PopoverTitle className={popoverRecipe().title}>{title}</PopoverTitle>
        )}
        {description === undefined ? null : (
          <PopoverDescription className={popoverRecipe().description}>
            {description}
          </PopoverDescription>
        )}
        {children === undefined ? null : <div className={popoverBodyStyle}>{children}</div>}
        {closeLabel === undefined ? null : (
          <PopoverClose
            aria-label={closeLabel}
            data-role="popover-close"
            className={popoverRecipe().close}
          >
            <IconCloseOutlineRegular size={14} />
          </PopoverClose>
        )}
      </PopoverContent>
    </UiPopover>
  );
}
