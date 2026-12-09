// `fileReferences` 组的**挂载行**：把这一组的 wire descriptor 挂到 `RemoteClient` 上，`remote.fileReferences` 面才存在。
//
// 谁消费它：上游 `ui-reference` 的 `@` **文件候选**——`ctx.remote.fileReferences.list(sessionId, query, signal)`
// （`vendor/deepseek-harness/packages/client/ui-reference/src/client/index.ts:109`，声明在 57 行那句 `inject` 里）。
// 组没挂时那一读拿到的是 `undefined`，真机症状是输入框打 `@` 一条候选都不出，控制台一句
// `[ui-input-trigger] source "reference" candidates failed: TypeError: Cannot read properties of undefined (reading 'list')`
// ——文件候选与会话候选在同一个 `Promise.all` 里，一条抛就整批失败。
//
// 为什么此前一直没发现：宿主面（`server/file-references.endpoint.ts`）在，网关那头 `fileReferences/list` 答得出来，
// 而客户端少这一行**不报装配错误**——只在按 `@` 时崩在消费方。
//
// descriptor 从**本包的契约类**编译（`remoteDescriptorsOf(FileReferencesEndpoint)`，与宿主侧那一行同一份声明）：
// 不 `$mount` 上游那份 `TYPERT_REMOTE` 产物——wire 契约是本包生成的那一份。与 `session-group.mount.ts` 同一做法。
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { remoteDescriptorsOf } from "@morlay/zephyr-app/contract";
import { FileReferencesEndpoint } from "@morlay/dsh-conversation/endpoint";

/** `remote.fileReferences` 的挂载行（只挂 descriptor，不实现任何方法）。 */
@Injectable()
export class FileReferencesGroupMount implements OnInit {
  private readonly remote = inject(RemoteClient);

  /**
   * 挂上这一组。
   * @param ctx - 本行 ctx：disposer 挂在它上面，卸载随行 fiber。
   * @returns 装配完成。
   */
  async onInit(ctx: Context): Promise<void> {
    const dispose = await this.remote.$mount({
      package: "@morlay/dsh-conversation",
      ...remoteDescriptorsOf(FileReferencesEndpoint),
    });
    ctx.effect(() => dispose);
  }
}
