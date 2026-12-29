// 平台方言：把规则追加到官方 runner 的 argv。
//
// 各平台能表达的不一样（见 `DIALECT_CAPABILITIES`），表达不了的由装配期告警说明，不在这里静默丢弃。
import { realpath, stat } from "node:fs/promises";
import { isEmptyRules, isUnder, type CompiledRules } from "./rules.ts";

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

  /** `pattern`：glob 形式；`missing`：路径此刻不存在；`unsupported-type`：不是目录也不是普通文件。 */
  readonly reason: "pattern" | "missing" | "unsupported-type";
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
  // `--` 优先于 `r-` 与 `rw`：同一设备路径被拒绝时不再为它生成绑定——设备节点掩蔽不了
  // （既挂不上 tmpfs 也绑不成 /dev/null），下面按今天的掩蔽分派交 onSkip 点名。
  const deniedDevices = new Set(rules.denyDevices);
  for (const root of rules.allowRoots) {
    if (deniedDevices.has(root)) continue;
    // `/dev` 下的设备用 `--dev-bind-try`（`--bind-try` 挂载的节点设备不可用）；其余路径照旧。
    additions.push(rules.allowDevices.includes(root) ? "--dev-bind-try" : "--bind-try", root, root);
  }
  for (const path of rules.readOnlySubtrees) {
    if (deniedDevices.has(path)) continue;
    additions.push("--ro-bind-try", path, path);
  }
  // glob 形式在 bwrap 里表达不了（它只有挂载，没有模式匹配）：跳过并点名，不静默。
  for (const pattern of [...rules.readOnlyPatterns, ...rules.denyPatterns]) {
    options.onSkip?.({ entry: pattern.source, reason: "pattern" });
  }

  const directories: string[] = [];
  const files: string[] = [];
  for (const path of rules.denySubtrees) {
    const canonical = await realpath(path).catch(() => undefined);
    const info = canonical === undefined ? undefined : await stat(canonical).catch(() => undefined);
    if (canonical === undefined || info === undefined) {
      options.onSkip?.({ entry: path, reason: "missing" });
      continue;
    }
    // 只有目录与普通文件能掩蔽：FIFO / 套接字 / 设备节点既挂不上 tmpfs 也挂不上 `/dev/null`。
    if (info.isDirectory()) directories.push(canonical);
    else if (info.isFile()) files.push(canonical);
    else options.onSkip?.({ entry: path, reason: "unsupported-type" });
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
  // 已被某个 `--` 目录罩住的文件不再单点挂载：同一路径先 tmpfs 再 ro-bind 会失败。
  for (const path of files
    .filter((file) => !outermost.some((directory) => isUnder(file, directory)))
    .sort((left, right) => left.localeCompare(right))) {
    additions.push("--ro-bind", "/dev/null", path);
  }

  return [...argv.slice(0, separator), ...additions, ...argv.slice(separator)];
}

function extendLandlock(argv: readonly string[], rules: CompiledRules): string[] {
  const separator = separatorIndex(argv);
  const additions = rules.allowRoots.flatMap((root) => ["--rw", root]);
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
