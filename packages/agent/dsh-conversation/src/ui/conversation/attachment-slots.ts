// 上游附件 UI（client 行）：作者区的附件按钮与共享画廊。
//
// inject 是 `slots` 与 `fileDrag`：前者是输入区与画廊的座位，后者是拖拽传输面（上游 `ui-file-drag` 行提供，
// 名字由上游 `ctx.provide` 留在那一行的作用域里，依赖表按那个名字（`fileDrag`）交）。
import * as UiAttachmentPlugin from "@deepseek-ai/dsh-client-ui-attachment/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

import { FileDragClient, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class AttachmentSlots extends fromCordis(UiAttachmentPlugin, {
  deps: { slots: Slots, fileDrag: FileDragClient },
}) {}
