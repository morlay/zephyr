// 模态框：居中的对话框，压在模糊的页面上。
// 打开 / 关闭、焦点陷阱与归还、Escape、点击遮罩都由 `@ui-sdk/react/dialog` 绑定
// （卡片与遮罩各自进 top layer，不用自己建 portal）；
// 视觉直接吃上游 `ui-primitives` 的 `Modal.module.css`，差异（top layer 下的定位与遮罩底色）在
// `Modal.extra.module.css`。

import type { KeyboardEventHandler, ReactNode } from "react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/Modal.module.css";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { classes } from "../classes.ts";
import { IconCloseOutlineRegular, IconWarningOutlineRegular } from "../icons/icons.tsx";
import extraCss from "./Modal.extra.module.css";

interface ModalBaseProps {
  /** 对话框是不是显示着。 */
  open: boolean;
  /** 应用层的关闭命令：Escape、点遮罩、关闭按钮都走它。 */
  onClose: () => void;
  /** 对话框标题（同时也当无障碍名）。 */
  title: string;
  /** `warning` 档：标题前加一枚琥珀警告图标。 */
  tone?: "warning";
  /** 标题下的一句支持性说明。 */
  description?: string;
  /** 对话框正文。 */
  children?: ReactNode;
  /** 动作行（取消 / 确认）。 */
  footer?: ReactNode;
  /** 卡片上的额外类。 */
  className?: string;
  /** 内容区（可滚动那一段）的额外类。 */
  contentClassName?: string;
  /** 在文档级 Escape 监听之前拦一次键（嵌套对话框用）。 */
  onKeyDownCapture?: KeyboardEventHandler<HTMLDivElement>;
  /** 调用方已经自己模糊了页面时置 false（缺省 true）。 */
  backdropBlur?: boolean;
}

type ModalProps = ModalBaseProps &
  (
    | { headless: true; closeLabel?: never }
    | { headless?: false; closeLabel: string }
  );

/**
 * 画一个居中的模态框（关闭时什么都不渲染）。
 * @param props - 开关、标题、正文、动作行与关窗按钮的无障碍名。
 * @returns 关闭时 `null`；否则遮罩 + 卡片。
 */
export function Modal({
  open,
  onClose,
  title,
  closeLabel,
  description,
  children,
  footer,
  className,
  contentClassName,
  onKeyDownCapture,
  headless = false,
  backdropBlur = true,
  tone,
}: ModalProps): ReactNode {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogBackdrop
        className={classes(
          uiCss.mask,
          extraCss.mask,
          backdropBlur ? undefined : extraCss.noBlur,
        )}
      />
      <DialogContent
        data-role="modal"
        aria-label={headless ? title : undefined}
        onKeyDownCapture={onKeyDownCapture}
        className={classes(
          uiCss.dialog,
          extraCss.dialog,
          !headless && tone === "warning" ? uiCss.warning : undefined,
          className,
        )}
      >
        {headless ? (
          children
        ) : (
          <>
            <div className={classes(uiCss.content, contentClassName)}>
              <div className={uiCss.header}>
                <DialogTitle className={classes(uiCss.title)}>
                  {tone === "warning" && (
                    <IconWarningOutlineRegular size={18} className={uiCss.warningIcon} />
                  )}
                  {title}
                </DialogTitle>
                <DialogClose className={classes(uiCss.close)} aria-label={closeLabel}>
                  <IconCloseOutlineRegular size={14} />
                </DialogClose>
              </div>
              {description !== undefined && description !== "" && (
                <DialogDescription className={classes(uiCss.description)}>{description}</DialogDescription>
              )}
              {children !== undefined && <div className={uiCss.body}>{children}</div>}
            </div>
            {footer !== undefined && <div className={uiCss.footer}>{footer}</div>}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
