// shell 执行器：上游 `SandboxBashExecutor` 经 `fromCordis` 接管。
import { SandboxBashExecutor } from "@deepseek-ai/dsh-bash-sandbox";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Shell } from "@morlay/dsh-shell/contract";
import { Subprocess } from "@morlay/dsh-subprocess/contract";
import { Sandbox } from "@morlay/dsh-sandbox/contract";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";

@Injectable()
export class BashSandbox extends fromCordis(Shell, SandboxBashExecutor, {
  deps: { subprocess: Subprocess, sandbox: Sandbox, sandboxPolicy: SandboxPolicy },
}) {}
