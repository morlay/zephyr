// 子进程运行时：上游 `LocalSubprocessRuntime` 经 `fromCordis` 接管。
import { LocalSubprocessRuntime } from "@deepseek-ai/dsh-subprocess-local";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SubprocessRuntime } from "@morlay/dsh-subprocess/contract";

/**
 * `subprocess` 服务的默认实现：上游 `LocalSubprocessRuntime` 直装。
 *
 * 两参 `fromCordis(契约, 上游类)` 不是可选项：单参会把令牌按上游包名派生，`inject(SubprocessRuntime)` 立刻没有提供者。
 */
@Injectable()
export class SubprocessDefault extends fromCordis(SubprocessRuntime, LocalSubprocessRuntime) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}
