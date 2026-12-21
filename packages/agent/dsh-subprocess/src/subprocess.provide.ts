import { provide } from "@morlay/zephyr";
import { SubprocessDefault } from "@morlay/dsh-subprocess";

/**
 * 子进程运行时的装配清单：一行 `SubprocessDefault`（上游 `LocalSubprocessRuntime` 的适配行）。
 *
 * 住包根：本包没有 `src/endpoint/`（`subprocess` 只有服务面），`server/` 那一面就没有出处。
 * 消费方仍走 `@morlay/dsh-subprocess/server`——那个出口现在只把本文件转出去（名字留着，位置合规）。
 *
 * 装配位置：**要在 `provideShellServer()` 之前**——shell 的执行器行读 `ctx.subprocess`。
 */
export const provideSubprocess = provide([SubprocessDefault]);
