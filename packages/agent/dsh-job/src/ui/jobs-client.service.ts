// `ctx.jobs` 的实现（浏览器侧）：上游 `dsh-api-job-controller/client` 的 `apply` 经 `fromCordis` 照装。
//
// 上游那一行只做一件事——`new ClientJobs(ctx, { $stream, job }, model)`：把 `job` 那组 remote 的
// roster / follow / kill 拼成**引用计数**的流（同一会话两个看客共用一条 roster 流，最后一个看客走时收回）。
// 组件不碰传输，只读 `state`。
//
// `job` 那组 remote 的挂载归装载行（`JobEndpointClient` 声明了这一组）。本行经组面就位读口要这一组
// （`require`：等一轮挂载，未就位抛统一错误面 `RemoteGroupNotReadyError`），不注入客户端形态：
// 那是实现类，注入它等于把「谁实现的」写死在消费方。
import * as ClientJobsPlugin from "@deepseek-ai/dsh-api-job-controller/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient, RemoteGroupFaces } from "@morlay/zephyr-app/ui";
import { Jobs } from "@morlay/dsh-job/contract";
import { JobEndpoint } from "@morlay/dsh-job/endpoint";

/** 后台任务的数据面（浏览器半）。 */
@Injectable()
export class JobsClient extends fromCordis(Jobs, ClientJobsPlugin, {
  deps: { remote: RemoteClient },
}) {
  /** 组面就位的读口：注入它就把本行排到装载行之后（装配期的依赖边），不再自己轮询。 */
  private readonly faces = inject(RemoteGroupFaces);

  override async onInit(ctx: Context): Promise<void> {
    // 组面就位由读口判：未就位抛统一错误面（`RemoteGroupNotReadyError`，带 `remote.job`），
    // 别让上游 `const { job } = remote` 读到空面。
    await this.faces.require(JobEndpoint);
    await this.mount(ctx);
  }
}
