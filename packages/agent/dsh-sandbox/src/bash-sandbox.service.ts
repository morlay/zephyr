// shell 执行器：上游 `SandboxBashExecutor` 经 `fromCordis` 接管。
//
// `bash-sandbox` 命名空间（设置页「终端」卡片：`timeoutMs` / `maxOutputBytes`）由 `@Setting` 声明：
// schema 是上游 `LocalBashExecutor` 的 Config（`SandboxBashExecutor` 继承它），装配层的
// `configure(BashSandbox, { timeoutMs })` 是 base 层。
import { SandboxBashExecutor } from "@deepseek-ai/dsh-bash-sandbox";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SettingDeclaration as Setting, settingRow } from "@morlay/dsh-setting";
import { Shell } from "@morlay/dsh-shell/contract";
import { Subprocess } from "@morlay/dsh-subprocess/contract";
import { Sandbox } from "@morlay/dsh-sandbox/contract";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";

@Injectable()
@Setting({ ns: "bash-sandbox", config: SandboxBashExecutor.Config })
export class BashSandbox extends settingRow(
  fromCordis(Shell, SandboxBashExecutor, {
    deps: { subprocess: Subprocess, sandbox: Sandbox, sandboxPolicy: SandboxPolicy },
  }),
) {}
