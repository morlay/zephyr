// 沙箱规则：`access` 条目的解析、编译与命中判定。
//
// 三类前缀：`rw <路径>` 追加可写根、`r- <路径>` 只读、`-- <路径>` 拒绝。路径支持 `{{ env.NAME }}`
// 与 glob；`rw` 必须是具体路径（可写根没有通配语义）。相对路径相对**会话工作区**解析。
//
// 模板里的变量未设置或为空时**按前缀分档**：`rw` / `r-` 是用户想要的能力，跳过该条并点名（可选变量
// 不该让整份配置失效）；`--` 是用户写下的边界，跳过它就是静默放宽沙箱，所以照旧整份失败。
import { isAbsolute, normalize, resolve, sep } from "node:path";
// 两个纯函数是**值**（契约面只出类型）：从包根（宿主值面）取。
import { canonicalPath, writableRoots } from "@morlay/dsh-sandbox";
import type { SandboxExecutionPolicy } from "@morlay/dsh-sandbox/contract";

const ENV_TEMPLATE = /\{\{\s*env\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

const ACCESS_LINE = /^(rw|r-|--)(?:\s+(.*))?$/u;

const GLOB_META = /[*?[]/;

/**
 * 路径条目是不是 glob 形式（`*` / `?` / `[`）。
 * @param value - 规则里的路径。
 * @returns 含通配元字符为 `true`。
 */
export function isGlobPath(value: string): boolean {
  return GLOB_META.test(value);
}

const REGEX_META = /[\\^$+.(){}|]/;

/**
 * 条目里引用了、但变量未设置或为空的变量名（按出现顺序、去重）。
 *
 * 「未设置」与「空串」是同一件事（XDG 惯例：空串等于未设），判据只有这一处。
 * @param value - 条目原文（或任意含模板的文本）。
 * @param env - 进程环境。
 * @returns 缺失的变量名；全部有值时是空数组。
 */
function unsetEnvNames(value: string, env: NodeJS.ProcessEnv): string[] {
  const names = [...value.matchAll(ENV_TEMPLATE)].flatMap((match) => {
    const name = match[1];
    return name === undefined ? [] : [name];
  });
  return [...new Set(names)].filter((name) => (env[name] ?? "").length === 0);
}

export function expandEnvTemplates(value: string, env: NodeJS.ProcessEnv): string {
  const [missing] = unsetEnvNames(value, env);
  if (missing !== undefined) {
    throw new Error(
      `sandbox rules: "${value}" references the unset environment variable "${missing}"`,
    );
  }
  return value.replace(ENV_TEMPLATE, (_match, name: string) => env[name] ?? "");
}

export function globToRegexSource(pattern: string): string {
  let source = "";
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index] ?? "";
    if (char === "*") {
      if (pattern[index + 1] === "*") {
        index += 1;
        if (pattern[index + 1] === "/") {
          index += 1;
          source += "(.*/)?";
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
      continue;
    }
    if (char === "?") {
      source += "[^/]";
      continue;
    }
    if (char === "[") {
      const close = pattern.indexOf("]", index + 1);
      if (close === -1) {
        source += "\\[";
        continue;
      }
      const body = pattern.slice(index + 1, close);
      if (body.length === 0) {
        source += "\\[\\]";
        index = close;
        continue;
      }
      source += body.startsWith("!") ? `[^${body.slice(1)}]` : `[${body}]`;
      index = close;
      continue;
    }
    source += REGEX_META.test(char) ? `\\${char}` : char;
  }
  return source;
}

/** 被跳过的条目：`rw` / `r-` 引用的变量未设置或为空（`--` 不跳过，走整份失败）。 */
export interface SkippedAccessEntry {
  /** 条目原文（前缀 + 路径，空白已归一）。 */
  readonly entry: string;

  /** 该条目引用到的、未设置或为空的变量名。 */
  readonly variables: readonly string[];
}

// `RuleSource` 的定义在契约面（`./contract/sandbox-rules.contract.ts`）：契约面的 `SandboxRules.source()`
// 返回它，两个实现按它取同一份规则。这里转出，解析侧的消费方（`./rules.ts` 的老入口）不用改路径。
import type { RuleSource } from "@morlay/configurable-sandbox/contract";
export type { RuleSource };

export interface CompiledPattern {
  readonly source: string;

  readonly regex: RegExp;
}

export interface CompiledRules {
  readonly allowRoots: readonly string[];

  readonly readOnlySubtrees: readonly string[];

  readonly readOnlyPatterns: readonly CompiledPattern[];

  readonly denySubtrees: readonly string[];

  readonly denyPatterns: readonly CompiledPattern[];

  // 上一行三张子树清单里按设备意图处理的那些路径（`/dev` 下且不在 `NON_DEVICE_PATHS` 及其子树）：
  // 只有 Linux 方言（bwrap）按它把 `rw` 换成 `--dev-bind-try`、把 `r-` 记为 `read-only-device` 跳过并告警。
  readonly allowDevices: readonly string[];

  readonly readOnlyDevices: readonly string[];

  readonly denyDevices: readonly string[];
}

export function isEmptyRules(rules: CompiledRules): boolean {
  return (
    rules.allowRoots.length === 0 &&
    rules.readOnlySubtrees.length === 0 &&
    rules.readOnlyPatterns.length === 0 &&
    rules.denySubtrees.length === 0 &&
    rules.denyPatterns.length === 0
  );
}

export function withoutAllowRoots(rules: CompiledRules): CompiledRules {
  return rules.allowRoots.length === 0 ? rules : { ...rules, allowRoots: [], allowDevices: [] };
}

export function parseAccess(input: string | readonly string[] | undefined): RuleSource {
  const lines = (input === undefined ? [] : typeof input === "string" ? [input] : [...input])
    .flatMap((value) => value.split(/\r?\n/u))
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const allowWrite: string[] = [];
  const readOnly: string[] = [];
  const deny: string[] = [];
  for (const line of lines) {
    const match = ACCESS_LINE.exec(line);
    if (match === null) {
      throw new Error(
        `sandbox rules: access entry ${JSON.stringify(line)} must start with "rw " (write), "r- " (read-only) or "-- " (deny)`,
      );
    }
    const rule = (match[2] ?? "").trim();
    if (rule.length === 0) {
      throw new Error(`sandbox rules: access entry ${JSON.stringify(line)} carries no path`);
    }
    if (match[1] === "rw") allowWrite.push(rule);
    else if (match[1] === "r-") readOnly.push(rule);
    else deny.push(rule);
  }
  return { allowWrite, readOnly, deny };
}

/**
 * 把 `access` 条目展开成规则源。
 *
 * `rw` / `r-` 条目引用的变量未设置或为空 → **跳过该条**并交给 `onSkip`（不静默：调用方据此 warn
 * 点名变量与条目）；`--` 条目同样情况 → **抛错**（拒绝规则静默消失 = 沙箱静默放宽）。
 * @param access - 条目（数组或多行文本）。
 * @param env - 展开模板用的环境（生产传 `process.env`）。
 * @param onSkip - 每条被跳过的条目的去向；不传等于接受静默跳过，只该出现在测试里。
 * @returns 展开后的规则源。
 */
export function ruleSourceOf(
  access: string | readonly string[] | undefined,
  env: NodeJS.ProcessEnv,
  onSkip?: (skipped: SkippedAccessEntry) => void,
): RuleSource {
  const parsed = parseAccess(access);
  const optional = (prefix: "rw" | "r-", values: readonly string[]): string[] =>
    values.flatMap((value) => {
      const variables = unsetEnvNames(value, env);
      if (variables.length === 0) return [expandEnvTemplates(value, env)];
      onSkip?.({ entry: `${prefix} ${value}`, variables });
      return [];
    });
  // `--` 先展开：一份文件里既有可跳过的条目、又有不能跳过的条目时，只有「整份失效」这一条 warn
  // 该留下——先报跳过再报退化，读日志的人会以为剩下的规则还在。
  const deny = parsed.deny.map((value) => expandEnvTemplates(value, env));
  return {
    allowWrite: optional("rw", parsed.allowWrite),
    readOnly: optional("r-", parsed.readOnly),
    deny,
  };
}

function absolutize(value: string, workspaceRoot: string): string {
  // 绝对路径也过一遍 `resolve`：`..` 与重复分隔符去掉，device 判定与子树比较用的是同一个拼写。
  return isAbsolute(value) ? resolve(value) : resolve(workspaceRoot, value);
}

// `/dev` 下不按设备意图处理的固定清单：前三项是常规目录（走普通路径挂载），后五项是进程作用域的
// 内核符号链接（不经 `canonicalPath` 解链，避免落成宿主进程的 `/proc/<pid>/fd` 或 `/dev/pts/N`）。
const NON_DEVICE_DIR_PATHS: readonly string[] = ["/dev/shm", "/dev/mqueue", "/dev/hugepages"];

const DEV_SYMLINK_PATHS: readonly string[] = [
  "/dev/fd",
  "/dev/stdin",
  "/dev/stdout",
  "/dev/stderr",
  "/dev/core",
];

const NON_DEVICE_PATHS: readonly string[] = [...NON_DEVICE_DIR_PATHS, ...DEV_SYMLINK_PATHS];

/**
 * 路径是否属于 `/dev` 下的进程作用域符号链接（`/dev/fd`、`/dev/stdin` 等及其子树）。
 *
 * 这类链接在 Linux 上指向 `/proc/self/fd/*` 或 `/proc/kcore`：解链会落成宿主进程的
 * `/proc/<pid>/fd` 或 `/dev/pts/N`，既不代表子进程自身，也会让 `bwrap` 挂载失败。
 * @param path - 已绝对化的规则路径。
 * @returns 属于进程作用域 `/dev` 符号链接为 `true`。
 */
export function isDevSymlinkPath(path: string): boolean {
  if (isGlobPath(path)) return false;
  const normalized = normalize(path);
  return DEV_SYMLINK_PATHS.some((symlink) => isUnder(normalized, symlink));
}

function resolveRulePath(absolute: string): string {
  return isDevSymlinkPath(absolute) ? normalize(absolute) : canonicalPath(absolute);
}

/**
 * 路径是否按设备意图处理：`/dev` 之下（含 `/dev` 自身）且不在 {@link NON_DEVICE_PATHS} 及其子树。
 *
 * 判的是规则的**绝对路径拼写**（不解析符号链接）：设备节点的身份就是它的路径——`realpath` 会跟掉
 * `/dev/fd` 这类链接，也会在别的平台上把 `/dev` 拼成另一个前缀。glob 形式的条目不判设备
 * （模式不是具体路径）。
 * @param path - 已绝对化的规则路径。
 * @returns 按设备意图处理为 `true`。
 */
export function isDevicePath(path: string): boolean {
  if (isGlobPath(path)) return false;
  const normalized = normalize(path);
  if (!isUnder(normalized, "/dev")) return false;
  return !NON_DEVICE_PATHS.some((nonDevice) => isUnder(normalized, nonDevice));
}

function compilePaths(
  values: readonly string[],
  workspaceRoot: string,
): { subtrees: string[]; patterns: CompiledPattern[]; devices: string[] } {
  const subtrees: string[] = [];
  const patterns: CompiledPattern[] = [];
  const devices: string[] = [];
  for (const value of values) {
    const absolute = absolutize(value, workspaceRoot);
    if (isGlobPath(value)) {
      const pattern = `^${globToRegexSource(absolute)}$`;
      patterns.push({ source: pattern, regex: new RegExp(pattern) });
    } else {
      const path = resolveRulePath(absolute);
      subtrees.push(path);
      if (isDevicePath(absolute)) devices.push(path);
    }
  }
  return { subtrees, patterns, devices };
}

export function compileRules(source: RuleSource, workspaceRoot: string): CompiledRules {
  const allowRoots: string[] = [];
  const allowDevices: string[] = [];
  for (const value of source.allowWrite) {
    if (isGlobPath(value)) {
      throw new Error(`sandbox rules: rw entry "${value}" must name a concrete path, not a glob`);
    }
    const absolute = absolutize(value, workspaceRoot);
    const path = resolveRulePath(absolute);
    allowRoots.push(path);
    if (isDevicePath(absolute)) allowDevices.push(path);
  }
  const readOnly = compilePaths(source.readOnly, workspaceRoot);
  const deny = compilePaths(source.deny, workspaceRoot);
  return {
    allowRoots,
    allowDevices,
    readOnlySubtrees: readOnly.subtrees,
    readOnlyPatterns: readOnly.patterns,
    readOnlyDevices: readOnly.devices,
    denySubtrees: deny.subtrees,
    denyPatterns: deny.patterns,
    denyDevices: deny.devices,
  };
}

// 本包的可写根：官方那份 + `rw` 条目（只在 `workspace-write` 下追加）。
export function writableRootsWith(
  rules: CompiledRules,
  policy: SandboxExecutionPolicy,
): readonly string[] {
  const roots = writableRoots(policy);
  return policy.mode === "workspace-write" ? [...roots, ...rules.allowRoots] : roots;
}

/**
 * 路径是否在某个根之下（纯字符串判定，两侧都应是已规范化的绝对路径）。
 * @param path - 待判定的路径。
 * @param root - 根路径。
 * @returns 相等或在根之下为 `true`。
 */
export function isUnder(path: string, root: string): boolean {
  if (path === root) return true;
  return path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`);
}

function matches(
  canonicalTarget: string,
  subtrees: readonly string[],
  patterns: readonly CompiledPattern[],
): boolean {
  for (const subtree of subtrees) {
    if (isUnder(canonicalTarget, subtree)) return true;
  }
  return patterns.some((pattern) => pattern.regex.test(canonicalTarget));
}

export function isDenied(rules: CompiledRules, canonicalTarget: string): boolean {
  return matches(canonicalTarget, rules.denySubtrees, rules.denyPatterns);
}

export function isReadOnly(rules: CompiledRules, canonicalTarget: string): boolean {
  return matches(canonicalTarget, rules.readOnlySubtrees, rules.readOnlyPatterns);
}

export function blocksWrite(rules: CompiledRules, canonicalTarget: string): boolean {
  return isDenied(rules, canonicalTarget) || isReadOnly(rules, canonicalTarget);
}
