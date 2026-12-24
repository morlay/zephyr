// 右栏「代码预览」的只读代码查看器（上游 `ui-code-viewer` 的 client 半）。
//
// 它注册根级 Component Factory `code.viewer`（CodeMirror 只读查看器：语法高亮、文件内查找、复制）与
// `codeViewer` 字典；上游 `ui-sidebar-documentpreview` 的代码正文经这个 Factory 渲染。0.4 起代码预览固定
// 用它（`newFilePreview` 不再选择正文）——不挂这一行，代码正文会退回纯文本（见上游 upgrade guide
// `new-file-preview-removal`：自定义客户端插件名册要同时挂上它）。
import * as UiCodeViewerPlugin from "@deepseek-ai/dsh-client-ui-code-viewer/client";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

/** 代码查看器行：上游 client 插件的适配包装（`slots` / `locale` 是它的两个必需服务）。 */
@Injectable()
export class CodeViewerSlots extends fromCordis(UiCodeViewerPlugin, {
  deps: {
    slots: Slots,
    locale: Locale,
  },
}) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}
