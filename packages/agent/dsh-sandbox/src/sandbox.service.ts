// 沙箱提供者：上游 `LocalSandboxProvider` 经 `fromCordis` 接管。
import { LocalSandboxProvider } from "@deepseek-ai/dsh-sandbox-local";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Sandbox } from "@morlay/dsh-sandbox/contract";

@Injectable()
export class SandboxDefault extends fromCordis(Sandbox, LocalSandboxProvider) {}
