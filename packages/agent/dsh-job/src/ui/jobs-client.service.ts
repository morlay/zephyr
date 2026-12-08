// `ctx.jobs` 的实现（浏览器侧）：上游 `dsh-api-job-controller/client` 的 `apply` 经 `fromCordis` 照装。
//
// 上游那一行只做一件事——`new ClientJobs(ctx, { $stream, job }, model)`：把 `job` 那组 remote 的
// roster / follow / kill 拼成**引用计数**的流（同一会话两个看客共用一条 roster 流，最后一个看客走时收回）。
// 组件不碰传输，只读 `state`。
//
// `job` 那组 remote 的挂载不在这里：那是 `JobEndpointClient` 自己的 `onInit`。本行的 `onInit` 只判它挂上了
// （上游 `apply` 里 `const { job } = remote` 是属性读，挂上之前读到的是空）——不注入客户端形态：
// 那是实现类，注入它等于把「谁实现的」写死在消费方。
import * as ClientJobsPlugin from "@deepseek-ai/dsh-api-job-controller/client";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient, remoteNamespaceOf } from "@morlay/zephyr-app/ui";
import { groupNameOf } from "@morlay/zephyr-app/contract";
import { Jobs } from "@morlay/dsh-job/contract";
import { JobEndpoint } from "@morlay/dsh-job/endpoint";

/** 后台任务的数据面（浏览器半）。 */
@Injectable()
export class JobsClient extends fromCordis(Jobs, ClientJobsPlugin) {
  private readonly remote = inject(RemoteClient);

  override async onInit(ctx: Context): Promise<void> {
    // 时序守卫：`remote.job` 由 `JobEndpointClient.onInit` 的 `$mount` 登记（装配清单里它排在本行之前）。
    // 缺了说明有人把客户端形态换成了不挂载的替身：在这里就报，别让上游读到空面。
    const group = groupNameOf(JobEndpoint);
    if (remoteNamespaceOf(this.remote, group) === undefined) {
      throw new Error(
        `remote.${group} 还没挂上：装配清单里 JobEndpointClient 必须排在本行之前（它的 onInit 负责 $mount）`,
      );
    }
    await this.mount(ctx, undefined, { remote: this.remote });
  }
}
