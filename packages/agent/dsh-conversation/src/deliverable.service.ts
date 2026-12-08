// 交付物域的宿主半：两条行。
//
// - `WorkspaceChangesDefault`（`workspaceChanges` 服务）：变更摘要与 diff 的数据源；
// - `DeliverablesHostDefault`（`/api/present.*` 与 `/api/changes.*` 四条 HTTP 路由的注册方）。
//
// 这两行**必须一起装**：路由读 `workspaceChanges` 拿变更摘要，只装路由那一行会在 `present.host` 上
// 拿到的是「连接在、数据源不在」的 500，比 404 更难查。
//
// 上游两行都是**函数插件**（`export function apply`，没有 default export）：`fromCordis` 收 namespace。
import * as WorkspaceChangesPlugin from "@deepseek-ai/dsh-workspace-changes";
import * as DeliverablesHostPlugin from "@deepseek-ai/dsh-client-ui-deliverables";
import { Fs } from "@morlay/dsh-fs/contract";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";
import { SessionController, SessionQuery } from "@morlay/dsh-session/contract";
import { WorkspaceChanges } from "@morlay/dsh-conversation/contract";
import { Subprocess } from "@morlay/dsh-subprocess/contract";
import { WorkspaceFiles } from "@morlay/dsh-workspace/contract";
import { Connection } from "@morlay/zephyr-app";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

/**
 * `workspaceChanges` 服务：工作区变更的采集与比较（`git status` / `numstat` 那一层）。
 *
 * 上游 `inject = ['subprocess', 'fs']`：两个都由装配面交进去。
 */
@Injectable()
export class WorkspaceChangesDefault extends fromCordis(WorkspaceChanges, WorkspaceChangesPlugin) {
  private readonly subprocess = inject(Subprocess);

  private readonly fs = inject(Fs);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { subprocess: this.subprocess, fs: this.fs });
  }
}

/**
 * 交付物路由那一行：注册 `/api/present.host` / `/api/present.open` / `/api/changes.open` /
 * `/api/changes.diff`（浏览器半的 `Deliverables` 与 `ChangedFiles` 视图靠它们）。
 *
 * 上游 `inject` 七件全由装配面交进去——任何一个缺席，路由注册时读到的就是 `undefined`。
 */
@Injectable()
export class DeliverablesHostDefault extends fromCordis(DeliverablesHostPlugin) {
  private readonly connection = inject(Connection);

  private readonly sessionQuery = inject(SessionQuery);

  private readonly sessionController = inject(SessionController);

  // 这里要的是**上游服务面**（`WorkspaceFiles` 的读/列/观察）：注入契约令牌，由沙箱那行的适配行
  // 实现（`WorkspaceFilesDefault`）。wire 那一侧的契约类是 `WorkspaceFilesEndpoint`
  // （`@morlay/dsh-workspace/endpoint`），与本行无关。
  private readonly workspaceFiles = inject(WorkspaceFiles);

  private readonly fs = inject(Fs);

  private readonly sandboxPolicy = inject(SandboxPolicy);

  /** 同文件另一行发布的契约：注入契约令牌，不注入它自己的实现类。 */
  private readonly workspaceChanges = inject(WorkspaceChanges);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, {
      connection: this.connection,
      sessionQuery: this.sessionQuery,
      sessionController: this.sessionController,
      workspaceFiles: this.workspaceFiles,
      fs: this.fs,
      sandboxPolicy: this.sandboxPolicy,
      workspaceChanges: this.workspaceChanges,
    });
  }
}
