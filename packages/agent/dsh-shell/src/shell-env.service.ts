// shell 环境注册表：上游 `ShellEnvRegistry` 经 `fromCordis` 接管。
//
// 契约类名与上游那个类同名（都叫 `ShellEnvRegistry`）：契约是令牌，上游那份按 `Upstream` 前缀取。
import { ShellEnvRegistry as UpstreamShellEnvRegistry } from "@deepseek-ai/dsh-shell-env";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ShellEnvRegistry } from "@morlay/dsh-shell/contract";

@Injectable()
export class ShellEnvDefault extends fromCordis(ShellEnvRegistry, UpstreamShellEnvRegistry) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}
