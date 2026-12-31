// 平台方言：把规则追加到官方 runner 的 argv。
//
// 各平台能表达的不一样（见 `DIALECT_CAPABILITIES`），表达不了的由装配期告警说明，不在这里静默丢弃。
import { realpath, stat } from "node:fs/promises";
import {
  blocksWrite,
  isDenied,
  isDevSymlinkPath,
  isEmptyRules,
  isReadOnly,
  isUnder,
  type CompiledRules,
} from "./rules.ts";

export type SandboxDialect = "seatbelt" | "bwrap" | "landlock" | "windows-acl";

const SEPARATOR = "--";

export interface DialectCapabilities {
  readonly allowWrite: boolean;

  readonly readOnly: boolean;

  readonly denyReadWrite: boolean;

  /** glob 形式（带通配符的 `r-` / `--` 条目）能否表达：只有 Seatbelt 的 `(regex …)` 能。 */
  readonly subpathPatterns: boolean;
}

export const DIALECT_CAPABILITIES: Record<SandboxDialect, DialectCapabilities> = {
  seatbelt: { allowWrite: true, readOnly: true, denyReadWrite: true, subpathPatterns: true },
  bwrap: { allowWrite: true, readOnly: true, denyReadWrite: true, subpathPatterns: false },
  landlock: { allowWrite: true, readOnly: false, denyReadWrite: false, subpathPatterns: false },
  "windows-acl": {
    allowWrite: false,
    readOnly: false,
    denyReadWrite: false,
    subpathPatterns: false,
  },
};

/** 当前方言表达不了的条目（调用方据此点名告警——规则不许静默失效）。 */
export interface SkippedDialectEntry {
  /** 规则里的那一条（subtree 路径，或 pattern 源）。 */
  readonly entry: string;

  /**
   * - `pattern`：glob 形式；
   * - `missing`：路径此刻不存在；
   * - `unsupported-type`：既不是目录、普通文件也不是字符/块设备节点（或 `/dev/fd` 这类 bwrap 无法挂载的符号链接）；
   * - `read-only-device`：bwrap 的 `--ro-bind-try` / `--remount-ro` 强制带 `MS_NODEV`，无法让设备节点只读可用。
   */
  readonly reason: "pattern" | "missing" | "unsupported-type" | "read-only-device";
}

/** `extendConfinedArgv` 的可选回调。 */
export interface ExtendConfinedArgvOptions {
  /** 某条规则在当前方言下表达不了。调用方必须把它报出来（日志 / 告警），不许咽下去。 */
  readonly onSkip?: (skipped: SkippedDialectEntry) => void;
}

function separatorIndex(argv: readonly string[]): number {
  const index = argv.indexOf(SEPARATOR);
  if (index === -1) {
    throw new Error("sandbox rules: the confined argv carries no `--` separator to extend");
  }
  return index;
}

export function dialectOf(argv: readonly string[]): SandboxDialect | undefined {
  const separator = argv.indexOf(SEPARATOR);
  const runner = separator === -1 ? argv : argv.slice(0, separator);
  if (runner.includes("-p")) return "seatbelt";
  if (runner[0] === "bwrap") return "bwrap";
  if (runner.includes("--workspace")) return "windows-acl";
  if (runner.includes("--ro") || runner.includes("--rw")) return "landlock";
  return undefined;
}

/**
 * 去掉 bwrap runner 侧的 `--unshare-pid`，让受限子进程留在调用方（宿主）的 PID namespace 里。
 *
 * 只作用于 `--` 分隔符之前的 runner 参数，不动用户命令里的 `--unshare-pid`；
 * 若 runner 用了 `--unshare-all` 或 `--pidns`，无法安全拆出 PID namespace，直接抛错。
 * 非 bwrap 方言（Landlock / Seatbelt / Windows ACL）本身就在调用方 PID namespace 里，原样返回副本。
 * @param argv - 官方 runner 产出的受限命令行。
 * @returns 去掉 runner 侧 `--unshare-pid` 后的命令行副本。
 */
export function keepCallerPidNamespace(argv: readonly string[]): string[] {
  if (dialectOf(argv) !== "bwrap") return [...argv];
  const separator = separatorIndex(argv);
  const runner = argv.slice(0, separator);
  const pinned = runner.find((arg) => arg === "--unshare-all" || arg === "--pidns");
  if (pinned !== undefined) {
    throw new Error(
      `sandbox: hostPid cannot be honored because the bwrap runner uses ${pinned}; ` +
        "list the individual --unshare-* flags instead, without --unshare-pid or --pidns",
    );
  }
  return [...runner.filter((arg) => arg !== "--unshare-pid"), ...argv.slice(separator)];
}

function sbplString(value: string): string {
  return `"${value.replaceAll("\\", String.raw`\\`).replaceAll('"', String.raw`\"`)}"`;
}

function sbplRegexBody(source: string): string {
  if (source.includes('"')) {
    throw new Error(
      `sandbox rules: deny pattern ${JSON.stringify(source)} cannot be expressed in a Seatbelt profile`,
    );
  }
  return source;
}

function extendSeatbelt(argv: readonly string[], rules: CompiledRules): string[] {
  const index = argv.indexOf("-p");
  const profile = index === -1 ? undefined : argv[index + 1];
  if (profile === undefined) {
    throw new Error("sandbox rules: the Seatbelt runner argv carries no `-p` profile to extend");
  }
  const additions = [
    ...rules.allowRoots.map((root) => `(allow file-write* (subpath ${sbplString(root)}))`),
    ...rules.readOnlySubtrees.map((path) => `(deny file-write* (subpath ${sbplString(path)}))`),
    ...rules.readOnlyPatterns.map(
      (pattern) => `(deny file-write* (regex #"${sbplRegexBody(pattern.source)}"))`,
    ),
    ...rules.denySubtrees.map(
      (path) => `(deny file-read* file-write* (subpath ${sbplString(path)}))`,
    ),
    ...rules.denyPatterns.map(
      (pattern) => `(deny file-read* file-write* (regex #"${sbplRegexBody(pattern.source)}"))`,
    ),
  ];
  const extended = `${profile} ${additions.join(" ")}`;
  return [...argv.slice(0, index + 1), extended, ...argv.slice(index + 2)];
}

async function extendBwrap(
  argv: readonly string[],
  rules: CompiledRules,
  options: ExtendConfinedArgvOptions,
): Promise<string[]> {
  const separator = separatorIndex(argv);
  const additions: string[] = [];
  for (const root of rules.allowRoots) {
    // 命中优先级 `--` > `r-` > `rw`：被拒绝或只读覆盖的根（含父目录规则）不再生成可写绑定。
    if (isDenied(rules, root) || isReadOnly(rules, root)) continue;
    // `/dev/fd`、`/dev/stdin` 等在 bwrap `--dev /dev` 下是符号链接，不能作为挂载点。
    if (isDevSymlinkPath(root)) {
      options.onSkip?.({ entry: root, reason: "unsupported-type" });
      continue;
    }
    // `/dev` 下的设备用 `--dev-bind-try`（`--bind-try` 挂载的节点设备不可用）；其余路径照旧。
    additions.push(rules.allowDevices.includes(root) ? "--dev-bind-try" : "--bind-try", root, root);
  }
  for (const path of rules.readOnlySubtrees) {
    if (isDenied(rules, path)) continue;
    if (isDevSymlinkPath(path)) {
      options.onSkip?.({ entry: path, reason: "unsupported-type" });
      continue;
    }
    // bwrap 的 `--ro-bind-try`（以及 `--remount-ro`）强制带 `MS_NODEV`，Linux 会让设备节点的
    // `O_RDONLY` 打开也报 `EACCES`，无法表达「只读可用」：跳过并点名，避免破坏原有读能力。
    if (rules.readOnlyDevices.includes(path)) {
      options.onSkip?.({ entry: path, reason: "read-only-device" });
      continue;
    }
    additions.push("--ro-bind-try", path, path);
  }
  // glob 形式在 bwrap 里表达不了（它只有挂载，没有模式匹配）：跳过并点名，不静默。
  for (const pattern of [...rules.readOnlyPatterns, ...rules.denyPatterns]) {
    options.onSkip?.({ entry: pattern.source, reason: "pattern" });
  }

  const directories: string[] = [];
  const files: string[] = [];
  for (const path of rules.denySubtrees) {
    if (isDevSymlinkPath(path)) {
      options.onSkip?.({ entry: path, reason: "unsupported-type" });
      continue;
    }
    const canonical = await realpath(path).catch(() => undefined);
    const info = canonical === undefined ? undefined : await stat(canonical).catch(() => undefined);
    if (canonical === undefined || info === undefined) {
      options.onSkip?.({ entry: path, reason: "missing" });
      continue;
    }
    // 目录用只读 tmpfs 掩蔽；普通文件与字符/块设备节点用 `--ro-bind /dev/null` 掩蔽
    // （`--ro-bind` 自带 `MS_NODEV`，读写打开均报 `EACCES`，可掩蔽默认 `--dev /dev` 节点与
    // `rw` 设备目录下的子节点）；FIFO / 套接字等仍交 `onSkip`。
    if (info.isDirectory()) directories.push(canonical);
    else if (info.isFile() || info.isCharacterDevice() || info.isBlockDevice()) {
      files.push(canonical);
    } else options.onSkip?.({ entry: path, reason: "unsupported-type" });
  }

  // 嵌套的 `--` 目录只保留最外层：内层 tmpfs 叠在已挂好的最外层之下，bwrap 建挂载会失败。
  // 排序只为产物稳定（短路径在前、同长按字典序），不改变语义。
  const outermost = directories.filter(
    (path) => !directories.some((other) => other !== path && isUnder(path, other)),
  );
  for (const directory of outermost.sort(
    (left, right) => left.length - right.length || left.localeCompare(right),
  )) {
    additions.push("--tmpfs", directory, "--remount-ro", directory);
  }
  // 已被某个 `--` 目录罩住的文件 / 设备节点不再单点挂载：同一路径先 tmpfs 再 ro-bind 会失败。
  for (const path of files
    .filter((file) => !outermost.some((directory) => isUnder(file, directory)))
    .sort((left, right) => left.localeCompare(right))) {
    additions.push("--ro-bind", "/dev/null", path);
  }

  return [...argv.slice(0, separator), ...additions, ...argv.slice(separator)];
}

function extendLandlock(argv: readonly string[], rules: CompiledRules): string[] {
  const separator = separatorIndex(argv);
  // 命中优先级 `--` > `r-` > `rw`：被拒绝或只读覆盖的路径不再追加 `--rw`（Landlock 无法扣减）。
  const additions = rules.allowRoots
    .filter((root) => !blocksWrite(rules, root))
    .flatMap((root) => ["--rw", root]);
  return [...argv.slice(0, separator), ...additions, ...argv.slice(separator)];
}

export async function extendConfinedArgv(
  argv: readonly string[],
  rules: CompiledRules,
  options: ExtendConfinedArgvOptions = {},
): Promise<string[]> {
  if (isEmptyRules(rules)) return [...argv];
  const dialect = dialectOf(argv);
  if (dialect === undefined) {
    throw new Error(
      "sandbox rules: cannot extend an unrecognized sandbox runner argv; drop allowWrite/deny or configure a bwrap-compatible runnerCommand",
    );
  }
  switch (dialect) {
    case "seatbelt":
      return extendSeatbelt(argv, rules);
    case "bwrap":
      return extendBwrap(argv, rules, options);
    case "landlock":
      return extendLandlock(argv, rules);
    case "windows-acl":
      return [...argv];
  }
  // 联合已经穷尽（`dialectOf` 的返回值去掉 `undefined` 后只剩上表四支）：到这里说明它加了新方言
  // 却没接上——`never` 让这一行在编译期就红，运行期也 fail loud 而不是静默返回 `undefined`。
  const exhausted: never = dialect;
  throw new Error(`sandbox rules: 未知的沙箱方言 ${String(exhausted)}`);
}
