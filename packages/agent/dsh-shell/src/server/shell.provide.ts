import { provide } from "@morlay/zephyr";
import { ShellEnvDefault } from "@morlay/dsh-shell";
import { TerminalDefault } from "./terminal.service.ts";

/**
 * shell 环境：**纯注册表**（`ShellEnv`），无部署值。
 *
 * **不带 subprocess**：那是独立域（`@morlay/dsh-subprocess` 的 `provideSubprocess()`）。
 * 装配面要起进程时两行都装，且 subprocess 在前（shell 的执行器读 `ctx.subprocess`）。
 */
export const provideShell = provide([ShellEnvDefault]);

/**
 * 宿主终端：装上游 `TerminalController`（host 能力）。
 *
 * **端点描述不在这里登记**：`terminal/*` 的认领与流式标记由上游实例自己给——`typertRemote` 绑定 +
 * 原型上的 `@Remote({ mode: 'stream' })` 标记，网关按它算 `collectSrcClaims` / `resolveSrcDescriptor`。
 * 宿主的 `typert.remotes` 没有别的读口，再写一条 `remotes.register(...)` 只会让组名与 descriptor 多一个 home。
 * 本包也没有自己标 `@RemoteGroup` 的宿主行：`@RemoteGroup` 声明（`endpoint/terminal.endpoint.ts`，带
 * `loadTypertRemote`）是契约面，客户端由 `TerminalEndpointClient` 自己 `$mount`。
 *
 * **不能与 `provideShell()` 合并**：`TerminalDefault` 构造期（`super(ctx, name)` 当场）就做注入检查，
 * 必须排在 `sandboxPolicy` / `workingDirectory` 的提供者**之后**；而 `provideShell()` 被大量「只跑子进程」
 * 的装配用在最前面。两者顺序不同段。
 */
export const provideTerminal = provide([TerminalDefault]);
