// 警示对话框：打断当前操作、等一个回答（「删除这个文件？」）的模态。
// 开关、焦点陷阱与归还、Escape、点遮罩不作答、两个回答（`value=confirm`）都由 `@ui-sdk/react/alert-dialog`
// 绑定；卡片与遮罩各自进 top layer，定位与 z-index 归 ui-sdk。
// 视觉自写（上游 `ui-primitives` 没有同名件）：遮罩与卡片照上游 `Modal.module.css` 的 `.mask` / `.dialog`
// （`--dsw-alias-bg-mask-1` 底 + `--dsw-mask-blur` 模糊、`--dsw-alias-bg-layer-2` 底、
// `--dsw-radius-panel` 圆角、`--dsw-elevation-prominent` 阴影、16/24/500 标题、14/22 描述），
// 两个回答照上游 `Button.module.css` 的 `.sm` / `.primary` 与 `Button.extra.module.css` 的 `tone=danger`。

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
import { IconWarningOutlineRegular } from "../icons/icons.tsx";
import css from "./AlertDialog.module.css";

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
        className={classes(css.trigger, className)}
        {...(triggerLabel === undefined ? {} : { "aria-label": triggerLabel })}
      >
        {trigger}
      </AlertDialogTrigger>
      <AlertDialogBackdrop data-role="alert-dialog-backdrop" className={classes(css.backdrop)} />
      <AlertDialogContent
        data-role="alert-dialog"
        className={classes(css.content, tone === "danger" ? css.danger : undefined)}
      >
        <AlertDialogTitle className={classes(css.title)}>
          {tone === "danger" ? (
            <IconWarningOutlineRegular size={18} className={classes(css.warningIcon)} />
          ) : null}
          {title}
        </AlertDialogTitle>
        {description === undefined ? null : (
          <AlertDialogDescription className={classes(css.description)}>
            {description}
          </AlertDialogDescription>
        )}
        {children === undefined ? null : <div className={classes(css.body)}>{children}</div>}
        <div className={classes(css.actions)}>
          <AlertDialogClose
            data-role="alert-dialog-cancel"
            className={classes(css.action)}
            onClick={() => {
              onCancel?.();
            }}
          >
            {cancelLabel}
          </AlertDialogClose>
          <AlertDialogClose
            value="confirm"
            data-role="alert-dialog-confirm"
            className={classes(css.action, css.confirm)}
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
