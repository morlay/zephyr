// 警示对话框：打断当前操作、等一个回答（「删除这个文件？」）的模态。
// 开关、焦点陷阱与归还、Escape、点遮罩不作答、两个回答（`value=confirm`）都由 `@ui-sdk/react/alert-dialog`
// 绑定；卡片与遮罩各自进 top layer，定位与 z-index 归 ui-sdk。
// 视觉在 `AlertDialog.css.ts`：卡片 recipe 吃 `dialog` 的 `open` part state，确认按钮 recipe 吃设计变体 `tone`；
// 上游的遮罩模糊值是 `none`，所以遮罩只铺 `background.overlay`。

import type { ReactNode } from "react";
import {
  AlertDialog as UiAlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { classes } from "../classes.ts";
import { TriangleAlert } from "../icons/icons.tsx";
import {
  alertDialogActionStyle,
  alertDialogActionsStyle,
  alertDialogBackdropStyle,
  alertDialogBodyStyle,
  alertDialogConfirmRecipe,
  alertDialogContentRecipe,
  alertDialogDescriptionStyle,
  alertDialogTitleStyle,
  alertDialogTriggerStyle,
  alertDialogWarningIconStyle,
} from "./AlertDialog.css.ts";

export interface AlertDialogProps {
  /** 对话框是不是开着；控件完全受控。 */
  open: boolean;
  /** 请求的开合状态（Escape、任一回答都走这里）。 */
  onOpenChange: (next: boolean) => void;
  /** 触发器里的内容。 */
  trigger: ReactNode;
  /** 触发器的无障碍名（省略时用可见文案）。 */
  triggerLabel?: string | undefined;
  /** 问的那一句话（同时是对话框的无障碍名）。 */
  title: string;
  /** 后果的说明（可省）。 */
  description?: string | undefined;
  /** 正文（可省）。 */
  children?: ReactNode;
  /** 确认按钮的文案（本地化，由渲染点给）。 */
  confirmLabel: string;
  /** 取消按钮的文案（本地化，由渲染点给）。 */
  cancelLabel: string;
  /** `danger` 档：标题前加一枚琥珀警告图标，确认按钮换成错误色。 */
  tone?: "danger";
  /** 按下确认（`value=confirm` 的那个回答）。 */
  onConfirm?: () => void;
  /** 按下取消。 */
  onCancel?: () => void;
  /** 摆放用的额外类（落在触发器上）。 */
  className?: string | undefined;
}

/**
 * 画一个警示对话框。
 * @param props - 开关、触发器、标题 / 说明 / 正文、两个回答的文案与回调。
 * @returns 触发器与（打开时的）遮罩 + 卡片。
 */
export function AlertDialog({
  open,
  onOpenChange,
  trigger,
  triggerLabel,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel,
  tone,
  onConfirm,
  onCancel,
  className,
}: AlertDialogProps): ReactNode {
  return (
    <UiAlertDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
      }}
    >
      <AlertDialogTrigger
        data-role="alert-dialog-trigger"
        className={classes(alertDialogTriggerStyle, className)}
        {...(triggerLabel === undefined ? {} : { "aria-label": triggerLabel })}
      >
        {trigger}
      </AlertDialogTrigger>
      <AlertDialogBackdrop data-role="alert-dialog-backdrop" className={alertDialogBackdropStyle} />
      <AlertDialogContent
        data-role="alert-dialog"
        className={(state) => alertDialogContentRecipe({ open: state.open })}
      >
        <AlertDialogTitle className={alertDialogTitleStyle}>
          {tone === "danger" ? (
            <TriangleAlert
              size={18}
              strokeWidth={1.5}
              aria-hidden="true"
              className={alertDialogWarningIconStyle}
            />
          ) : null}
          {title}
        </AlertDialogTitle>
        {description === undefined ? null : (
          <AlertDialogDescription className={alertDialogDescriptionStyle}>
            {description}
          </AlertDialogDescription>
        )}
        {children === undefined ? null : <div className={alertDialogBodyStyle}>{children}</div>}
        <div className={alertDialogActionsStyle}>
          <AlertDialogClose
            data-role="alert-dialog-cancel"
            className={alertDialogActionStyle}
            onClick={() => {
              onCancel?.();
            }}
          >
            {cancelLabel}
          </AlertDialogClose>
          <AlertDialogClose
            value="confirm"
            data-role="alert-dialog-confirm"
            className={alertDialogConfirmRecipe({ tone: tone ?? "default" })}
            onClick={() => {
              onConfirm?.();
            }}
          >
            {confirmLabel}
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </UiAlertDialog>
  );
}
