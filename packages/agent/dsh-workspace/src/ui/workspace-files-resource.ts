// `file` 资源协议的 provider（上游 `api/workspace-files` 的 client 半）。
//
// 文件预览读的是 `dsh-resource://file/session/<id>/<path>`，`useResource('file')` 走 `ctx.resources`——
// 没有这个 provider，`status` 就是 `'none'`，界面显示「文件资源服务不可用」。
// 它按「工作区文件组」 的 `stat` + `changes` 流算版本，所以那一组的 descriptor 要**先**挂上：
// 装配清单里 `WorkspaceFilesEndpointClient` 排在本行之前（本行不注入它的实现类——实现只出现在清单里），
// 组名按契约取（`workspaceFilesGroupName()`，home 在 `@RemoteGroup`）。
import * as UiWorkspaceFilesPlugin from "@deepseek-ai/dsh-api-workspace-files/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient, ResourcesClient } from "@morlay/zephyr-app/ui";
import { remoteNamespaceKey } from "@morlay/zephyr-app/ui";
import { workspaceFilesGroupName } from "@morlay/dsh-workspace/endpoint";

@Injectable()
export class WorkspaceFilesResource extends fromCordis(UiWorkspaceFilesPlugin) {
  private readonly resources = inject(ResourcesClient);

  private readonly remote = inject(RemoteClient);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      resources: this.resources,
      remote: this.remote,
      // 带点的名字按字面键给（`withDeps` 只按 `Object.hasOwn` 替换）。
      [remoteNamespaceKey(workspaceFilesGroupName())]: this.remote,
    });
  }
}
