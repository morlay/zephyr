// 渲染进程的远程调试（CDP）端口：**显式开关才开**（`ZEPHYR_DESKTOP_REMOTE_DEBUGGING_PORT` 或命令行
// `--remote-debugging-port`）。默认关：CDP 端口等于完全控制渲染进程，不该常开。
//
// 排查前端性能时用它：开了之后本机 Chrome DevTools / chrome-devtools-mcp（`--browserUrl`）能直接接
// 渲染进程的 CDP（Performance / Network / Console），不用手工开 DevTools 窗口。
// 走 Chromium 的 `remote-debugging-port`：它只绑回环地址；`0` 表示让 Chromium 自己选端口，
// 真实端口与 ws 路径写进 `<userData>/DevToolsActivePort`。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CommandLineLike } from "./js-flags.ts";

/** 显式开关（环境变量）：值就是端口号（0..65535 的整数；`0` = 自动选端口）。 */
export const REMOTE_DEBUGGING_PORT_ENV = "ZEPHYR_DESKTOP_REMOTE_DEBUGGING_PORT";

/** Chromium 的开关名（命令行直传与壳 `appendSwitch` 共用这同一个）。 */
export const REMOTE_DEBUGGING_PORT_FLAG = "remote-debugging-port";

/** Chromium 在 `--remote-debugging-port=0` 时把实际端口与 ws 路径写在这儿（userData 下）。 */
export const DEVTOOLS_ACTIVE_PORT_FILE = "DevToolsActivePort";

/**
 * 读端口值（env 或命令行开关的值）。
 * @param raw - 没给 / 空串 / 非法值都算没开。
 * @returns 端口（0..65535），或 `undefined`（不开）。
 */
export function remoteDebuggingPortOf(raw: string | undefined): number | undefined {
  if (raw === undefined || !/^\d+$/u.test(raw)) return undefined;
  const port = Number(raw);
  return port <= 65535 ? port : undefined;
}

/**
 * 从 argv 里读 `--remote-debugging-port`（`=<值>` 与空格两种写法）。
 * @param argv - 主进程命令行参数。
 * @returns 开关的值（原样字符串），或 `undefined`（没带）。
 */
export function remoteDebuggingPortArgOf(argv: readonly string[]): string | undefined {
  const flag = `--${REMOTE_DEBUGGING_PORT_FLAG}`;
  const prefix = `${flag}=`;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
    if (arg === flag) return argv[index + 1];
  }
  return undefined;
}

/**
 * 把远程调试端口挂到命令行。
 * @param commandLine - `app.commandLine`；必须在 `ready` 之前调用。
 * @param raw - 环境变量的值。
 * @returns 挂上去的端口，或 `undefined`（没开）。
 */
export function applyRemoteDebuggingPort(
  commandLine: CommandLineLike,
  raw: string | undefined,
): number | undefined {
  const port = remoteDebuggingPortOf(raw);
  if (port === undefined) return undefined;
  commandLine.appendSwitch(REMOTE_DEBUGGING_PORT_FLAG, String(port));
  return port;
}

/**
 * 本次进程的远程调试端口：命令行已带开关（Chromium 自己认）就不再挂；否则 env 生效（壳挂到命令行）。
 * @param commandLine - `app.commandLine`；必须在 `ready` 之前调用。
 * @param env - 环境变量的值。
 * @param argv - 主进程命令行参数。
 * @returns 端口（0..65535），或 `undefined`（没开）。
 */
export function activeRemoteDebuggingPortOf(
  commandLine: CommandLineLike,
  env: string | undefined,
  argv: readonly string[],
): number | undefined {
  const fromArgv = remoteDebuggingPortArgOf(argv);
  if (fromArgv !== undefined) return remoteDebuggingPortOf(fromArgv);
  return applyRemoteDebuggingPort(commandLine, env);
}

/**
 * `DevToolsActivePort` 文件内容的首行就是实际端口（`--remote-debugging-port=0` 时用它）。
 * @param content - 文件文本。
 * @returns 端口，或 `undefined`（读不出）。
 */
export function devtoolsActivePortOf(content: string): number | undefined {
  const first = content.split(/\r?\n/u)[0] ?? "";
  return remoteDebuggingPortOf(first);
}

/**
 * 远程调试端点的地址：端口已知直接用；`0` 时读 `<userData>/DevToolsActivePort`。
 * @param userData - Electron 的 userData 目录。
 * @param port - 本次进程的远程调试端口。
 * @returns `http://127.0.0.1:<端口>`，或 `undefined`（读不出实际端口）。
 */
export async function remoteDebuggingAddressOf(
  userData: string,
  port: number,
): Promise<string | undefined> {
  if (port > 0) return `http://127.0.0.1:${String(port)}`;
  let content: string;
  try {
    content = await readFile(join(userData, DEVTOOLS_ACTIVE_PORT_FILE), "utf8");
  } catch {
    return undefined;
  }
  const actual = devtoolsActivePortOf(content);
  if (actual === undefined || actual === 0) return undefined;
  return `http://127.0.0.1:${String(actual)}`;
}

/**
 * 重启（`app.relaunch`）用的参数：去掉已有开关，按需追加 `--remote-debugging-port=<port>`。
 * @param args - 原 argv（不含可执行文件）。
 * @param port - `undefined` 表示关掉（只去掉开关）。
 * @returns 新的参数列表。
 */
export function relaunchArgsWithRemoteDebuggingOf(
  args: readonly string[],
  port: number | undefined,
): string[] {
  const flag = `--${REMOTE_DEBUGGING_PORT_FLAG}`;
  const prefix = `${flag}=`;
  const out: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg.startsWith(prefix)) continue;
    if (arg === flag) {
      index += 1;
      continue;
    }
    out.push(arg);
  }
  if (port !== undefined) out.push(`${prefix}${String(port)}`);
  return out;
}
