import { provide } from "@morlay/zephyr";
import { JobControllerRow, JobRegistryDefault } from "@morlay/dsh-job";
import { JobEndpointDefault } from "./job.endpoint.ts";
import { JobIdleGuard, ToolJobs } from "@morlay/dsh-job";

// 注册表 + 它的工具行（`job_list` / `job_output` / `job_kill`）+ `remote.job` 的宿主面 + 开发态换树用的
// 空闲守卫（`IdleGuard` 多值令牌）。
// `remote.job` 的 descriptor 与注册都在端点行的 `@RemoteGroup` 上（由装载入口统一读）。
//
// 装配位置**这一票不动**（注册表仍在应用根）：它内部按 `scopeOf(ctx)` 分层。按 scope 装配要连着
// 消费方（`ToolJobs` / `JobControllerRow` / `JobIdleGuard`）一起量，见 `packages/agent/.agents/designs/20261118-per-agent装配的scope分派.md` 的「现状事实」4（分派结论）。
export const provideJobServer = provide([
  JobRegistryDefault,
  ToolJobs,
  // 上游 `JobController` 的适配行 + 继承 `endpoint/` 契约的端点行。
  JobControllerRow,
  JobEndpointDefault,
  // 「job 域忙不忙」：开发态换树用（`IdleGuard` 多值令牌），装不装都不影响任务本身。
  JobIdleGuard,
]);
