// 模态框：居中的对话框，压在变暗的页面上。
// 打开 / 关闭、焦点陷阱与归还、Escape、点击遮罩都由 `@ui-sdk/react/dialog` 绑定
// （卡片与遮罩各自进 top layer，不用自己建 portal）；
// 视觉是 `Modal.css.ts` —— 重写自上游 `ui-primitives` 的 `Modal.module.css`（不再 import 上游表，token 换 our
// semantic）：遮罩与卡片的 top layer 定位、内部排版与 `tone="warning"` 的标题行都在那一份里，
// `open` part state 落退场淡出。

import type { KeyboardEventHandler, ReactNode } from "react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { classes } from "../classes.ts";
import { TriangleAlert, X } from "../icons/icons.tsx";
import {
  modalBodyRecipe,
  modalCardRecipe,
  modalCloseStyle,
  modalContentStyle,
  modalDescriptionStyle,
  modalFooterStyle,
  modalHeaderStyle,
  modalMaskRecipe,
  modalTitleRecipe,
  modalWarningIconStyle,
} from "./Modal.css.ts";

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
  /**
   * 调用方已经自己模糊了页面时置 false（缺省 true）。
   * our 的遮罩只铺 `background.overlay`、没有模糊档（上游 `--dsw-mask-blur` 就是 `none`），所以这个开关保留以对齐
   * 调用方，不落视觉。
   */
  backdropBlur?: boolean;
}

type ModalProps = ModalBaseProps &
  ({ headless: true; closeLabel?: never } | { headless?: false; closeLabel: string });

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
  tone,
}: ModalProps): ReactNode {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogBackdrop className={(state) => modalMaskRecipe({ open: state.open })} />
      <DialogContent
        data-role="modal"
        aria-label={headless ? title : undefined}
        onKeyDownCapture={onKeyDownCapture}
        className={(state) => classes(modalCardRecipe({ open: state.open }), className)}
      >
        {headless ? (
          children
        ) : (
          <>
            <div className={classes(modalContentStyle, contentClassName)}>
              <div className={modalHeaderStyle}>
                <DialogTitle className={modalTitleRecipe({ tone })}>
                  {tone === "warning" && (
                    <TriangleAlert
                      size={18}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className={modalWarningIconStyle}
                    />
                  )}
                  {title}
                </DialogTitle>
                <DialogClose className={modalCloseStyle} aria-label={closeLabel}>
                  <X size={14} strokeWidth={1.5} aria-hidden="true" />
                </DialogClose>
              </div>
              {description !== undefined && description !== "" && (
                <DialogDescription className={modalDescriptionStyle}>
                  {description}
                </DialogDescription>
              )}
              {children !== undefined && (
                <div className={modalBodyRecipe({ tone })}>{children}</div>
              )}
            </div>
            {footer !== undefined && <div className={modalFooterStyle}>{footer}</div>}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
