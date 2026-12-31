// 文件输入：一个拖放区（也能点开系统选文件）+ 已选文件列表（每行带移除按钮）。
// 拖放判定（`data-dragging` / `data-drag-accept` / `data-drag-reject`）、选文件、接受类型与大小校验、
// 列表的 roving tabindex（方向键走位、Backspace 删掉当前项）都由 `@ui-sdk/react/file-input` 绑定；
// `value`（`File[]`）由调用方持有。
// 视觉是 `FileInput.css.ts` 的 recipe —— 拖放卡重写自上游 `ui-primitives` 的 `DropZone.module.css`（不再 import
// 上游表），文件列表与移除按钮是本包自写；拖放态挂 ui-sdk 的 `dragging` / `dragReject` part state。

import type { ReactNode } from "react";
import {
  FileInput as UiFileInput,
  FileInputDropzone,
  FileInputItem,
  FileInputItemRemove,
  FileInputList,
  FileInputTrigger,
  formatFileSize,
} from "@ui-sdk/react/file-input";
import { classes } from "../classes.ts";
import { Upload, X } from "../icons/icons.tsx";
import {
  fileInputDropzoneRecipe,
  fileInputItemMetaStyle,
  fileInputItemNameStyle,
  fileInputItemRecipe,
  fileInputLabelStyle,
  fileInputListStyle,
  fileInputRemoveRecipe,
  fileInputRootStyle,
  fileInputTriggerRecipe,
} from "./FileInput.css.ts";

export interface FileInputProps {
  /** 已选文件；控件完全受控。 */
  value: readonly File[];
  /** 请求的文件集合（选、拖入或移除之后）。 */
  onChange: (next: readonly File[]) => void;
  /** 拖放区里的提示文案（本地化，由渲染点给）。 */
  label: string;
  /** 选择按钮的文案（本地化，由渲染点给）。 */
  triggerLabel: string;
  /** 移除按钮的无障碍名（本地化；会拼上文件名）。 */
  removeLabel: string;
  /** 接受的文件类型（`accept` 同原生：`.png,image/*`）。 */
  accept?: string | undefined;
  /** 是否允许多选。 */
  multiple?: boolean;
  /** 单文件最大字节数（超出走 onReject，本包不接）。 */
  maxSize?: number | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个文件输入（拖放区 + 文件列表）。
 * @param props - 文件集合、回调与本地化文案。
 * @returns 拖放区与已选文件列表。
 */
export function FileInput({
  value,
  onChange,
  label,
  triggerLabel,
  removeLabel,
  accept,
  multiple = false,
  maxSize,
  disabled = false,
  className,
}: FileInputProps): ReactNode {
  return (
    <UiFileInput
      value={[...value]}
      onValueChange={(next) => {
        onChange(next);
      }}
      {...(accept === undefined ? {} : { accept })}
      multiple={multiple}
      {...(maxSize === undefined ? {} : { maxSize })}
      disabled={disabled}
      data-role="file-input"
      className={classes(fileInputRootStyle, className)}
    >
      <FileInputDropzone
        data-role="file-input-dropzone"
        className={(state) =>
          fileInputDropzoneRecipe({
            dragging: state.dragging,
            dragReject: state.dragReject,
            disabled: state.disabled,
          })
        }
      >
        <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
        <span className={fileInputLabelStyle}>{label}</span>
        <FileInputTrigger
          data-role="file-input-trigger"
          className={(state) => fileInputTriggerRecipe({ disabled: state.disabled })}
        >
          {triggerLabel}
        </FileInputTrigger>
      </FileInputDropzone>
      <FileInputList data-role="file-input-list" className={fileInputListStyle}>
        <FileInputItem
          data-role="file-input-item"
          className={(state) => fileInputItemRecipe({ disabled: state.disabled })}
        >
          {(state) => (
            <>
              <span className={fileInputItemNameStyle}>{state.file.name}</span>
              <span className={fileInputItemMetaStyle}>{formatFileSize(state.file.size)}</span>
              <FileInputItemRemove
                aria-label={`${removeLabel}：${state.file.name}`}
                data-role="file-input-item-remove"
                className={(removeState) =>
                  fileInputRemoveRecipe({ disabled: removeState.disabled })
                }
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
              </FileInputItemRemove>
            </>
          )}
        </FileInputItem>
      </FileInputList>
    </UiFileInput>
  );
}
