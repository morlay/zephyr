// 进程沙箱：底座是官方 `LocalSandboxProvider`，本类在它的 `confine` 结果上追加本包的规则。
//
// 形态与 `@morlay/dsh-sandbox` 的 `SandboxDefault` 一致：`fromCordis(契约, 上游类)` 包装。上游类是
// cordis `Service` —— `mount` 用根 ctx 构造它（`super(ctx, "sandbox")` 在那里注册），所以装配面
// `without(SandboxDefault)` 之后本行是 `sandbox` 的唯一提供者。规则与配置经 `mount` 的 deps 交给上游实例：
// 它按 `ctx.get("sandboxRules")` 读到的是这份契约面，不是全局单例。
import type { ConfinedArgv } from "@morlay/dsh-sandbox/contract";

/** 基类 `confine` 的第二个参数类型：按覆盖签名推导，避免与契约别名在可选字段上的差异。 */
type SandboxConfinePolicy = Parameters<LocalSandboxProvider["confine"]>[1];
import type { LocalSandboxConfig as UpstreamSandboxConfig } from "@morlay/dsh-sandbox";
import { LocalSandboxProvider } from "@morlay/dsh-sandbox";
import { Sandbox } from "@morlay/dsh-sandbox/contract";
import { Injectable, Logger, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SandboxRules, type SandboxSettings } from "@morlay/configurable-sandbox/contract";
import {
  extendConfinedArgv,
  keepCallerPidNamespace,
  type SkippedDialectEntry,
} from "./dialects.ts";
import { hasMethodOf, serviceNamedOf } from "./shape.ts";
import {
  compileRules,
  isGlobPath,
  isEmptyRules,
  withoutAllowRoots,
  type CompiledRules,
  type RuleSource,
} from "./rules.ts";

// 上游构造面的 ctx 类型：直接推导，不把 `@deepseek-ai/cordis` 引成依赖。
type UpstreamSandboxContext = ConstructorParameters<typeof LocalSandboxProvider>[0];

// deps 上的名字：上游实例按 `ctx.get("sandboxRules")` 读它（`fromCordis` 的 deps 替换读面）。
const RULES_DEP = "sandboxRules";

// 告警用的日志面：经 deps 交进去（测试替身可断言，与行里的 `inject(Logger)` 同一个实例）。
const LOGGER_DEP = "logger";

/**
 * 判据：值是日志面（本包只调 `warn`）。
 * @param value - 候选值。
 * @returns 能当日志面用。
 */
function isWarnFace(value: unknown): value is Pick<Logger, "warn"> {
  return hasMethodOf(value, "warn");
}

/**
 * 按名字取**必需**的日志面（装配清单保证它在）。
 * @param ctx - 上游 ctx。
 * @param name - deps 上的名字。
 * @returns 日志面。
 * @throws 没有它（或形状不对）。
 */
function requiredLoggerOf(ctx: unknown, name: string): Pick<Logger, "warn"> {
  const found = serviceNamedOf(ctx, name, isWarnFace);
  if (found === undefined) throw new TypeError(`[sandbox] 装配里没有 ${name}（或形状不对）`);
  return found;
}

// 交给官方基类的配置：它认的三个字段（其余字段是本包自己的）。
export function upstreamConfigOf(settings: SandboxSettings) {
  return {
    runnerCommand: [...settings.runnerCommand],
    runnerFailureSignatures: [...settings.runnerFailureSignatures],
    probeTimeoutMs: settings.probeTimeoutMs,
  };
}

/**
 * 判据：值是规则面（`source` / `resolve` 是这份代码真正调的两格）。
 * @param value - 候选值。
 * @returns 能不能当 `SandboxRules` 用。
 */
function isSandboxRules(value: unknown): value is SandboxRules {
  // 判据查**这份代码真正调的两格**：`source()`（编规则）与 `settings()`（交给官方基类的配置）。
  return hasMethodOf(value, "source") && hasMethodOf(value, "settings");
}

/**
 * 按名字取**必需**的规则面（装配清单保证它在）。
 * @param ctx - 上游 ctx。
 * @param name - 服务名。
 * @returns 规则面。
 * @throws 没有它（或形状不对）。
 */
function requiredRulesOf(ctx: unknown, name: string): SandboxRules {
  const found = serviceNamedOf(ctx, name, isSandboxRules);
  if (found === undefined) throw new TypeError(`[sandbox] 装配里没有 ${name}（或形状不对）`);
  return found;
}
/**
 * 装配期告警的文案：平台表达不了的条目点名说明（不静默失效）。
 *
 * 平台是参数而不是读 `process.platform`：用例在任意宿主上都能断言这几条。
 * @param rules - 规则源（加载期的条目，未编译）。
 * @param platform - 宿主平台（生产传 `process.platform`）。
 * @returns 要打出来的 warn 文案；没有降级项时为空。
 */
export function degradedRuleWarnings(
  rules: RuleSource,
  platform: NodeJS.Platform,
): readonly string[] {
  const grants = rules.allowWrite.length > 0;
  const readOnly = rules.readOnly.length > 0;
  const denials = rules.deny.length > 0;
  if (!grants && !readOnly && !denials) return [];
  if (platform === "darwin") return [];
  const warnings: string[] = [];
  if (readOnly || denials) {
    warnings.push(
      `configurable-sandbox: "r-" / "--" entries cannot be fully enforced for confined subprocesses on ${platform} ` +
        '(Seatbelt enforces both; bwrap mounts "r-" read-only and masks "--" with tmpfs / /dev/null; ' +
        "Landlock and the Windows ACL runner cannot express a subpath rule at all) " +
        "— tools that read through ctx.fs stay covered",
    );
    const patterns = [...rules.readOnly, ...rules.deny].filter(isGlobPath);
    if (patterns.length > 0) {
      warnings.push(
        `configurable-sandbox: glob entries are enforced only under Seatbelt (macOS) — the ${platform} child-process sandbox cannot express a path pattern: ` +
          patterns.map((pattern) => JSON.stringify(pattern)).join(", ") +
          " (ctx.fs still covers them)",
      );
    }
  }
  if (grants && platform === "win32") {
    warnings.push(
      'configurable-sandbox: "rw" entries cannot be granted to confined subprocesses on win32; ' +
        "ctx.fs covers the extra roots, the Windows ACL runner does not",
    );
  }
  return warnings;
}

// 官方提供者 + 规则追加。构造面与官方一致（`(ctx, config)`），规则从 deps 注入的读面取。
export class ConfigurableSandboxProvider extends LocalSandboxProvider {
  // `#` 私有：与包在外面的 Provider 字段不会撞名（TS 的 `private` 会）。
  private readonly rules: SandboxRules;

  private readonly skipWarnFace: Pick<Logger, "warn">;

  private readonly compiled = new Map<string, CompiledRules>();

  // 运行期跳过的条目只报一次：每次 confine 都会重解析同一批路径，重复告警只是噪音。
  private readonly warnedSkips = new Set<string>();

  constructor(ctx: UpstreamSandboxContext, config: UpstreamSandboxConfig) {
    super(ctx, config);
    this.rules = requiredRulesOf(ctx, RULES_DEP);
    this.skipWarnFace = requiredLoggerOf(ctx, LOGGER_DEP);
  }

  override async confine(
    argv: readonly string[],
    policy: SandboxConfinePolicy,
    signal?: AbortSignal,
  ): Promise<ConfinedArgv> {
    const confined = await super.confine(argv, policy, signal);
    // `hostPid = true` 在 `read-only` 与 `workspace-write` 下都生效（例如 `systemctl --user status`
    // 这类只读查询同样需要宿主 PID namespace）。
    const baseArgv = this.rules.settings().hostPid
      ? keepCallerPidNamespace(confined.argv)
      : confined.argv;
    const rules = this.rulesFor(policy.workspaceRoot);
    // `rw` 只在 `workspace-write` 下生效：显式选定的只读边界不因额外可写根放松。
    const effective = policy.mode === "workspace-write" ? rules : withoutAllowRoots(rules);
    if (isEmptyRules(effective)) {
      return baseArgv === confined.argv ? confined : { ...confined, argv: baseArgv };
    }
    return {
      ...confined,
      argv: await extendConfinedArgv(baseArgv, effective, {
        onSkip: (skipped) => this.warnSkipped(skipped),
      }),
    };
  }

  // 规则源是启动时读一次的那份：按工作区缓存编译结果。
  private rulesFor(workspaceRoot: string): CompiledRules {
    const cached = this.compiled.get(workspaceRoot);
    if (cached !== undefined) return cached;
    const compiled = compileRules(this.rules.source(), workspaceRoot);
    this.compiled.set(workspaceRoot, compiled);
    return compiled;
  }

  /** 子进程方言表达不了某条规则：点名报一次（不静默失效）。 */
  private warnSkipped(skipped: SkippedDialectEntry): void {
    const key = `${skipped.reason}:${skipped.entry}`;
    if (this.warnedSkips.has(key)) return;
    this.warnedSkips.add(key);
    const why =
      skipped.reason === "pattern"
        ? "bwrap cannot express a path pattern"
        : skipped.reason === "missing"
          ? "the path does not exist right now"
          : skipped.reason === "read-only-device"
            ? "bwrap cannot mount a device node read-only without nodev"
            : "it is neither a directory, regular file, nor device node (or is a symlink mount target)";
    this.skipWarnFace.warn(
      `configurable-sandbox: the child-process sandbox cannot apply ${JSON.stringify(skipped.entry)} (${why}); ctx.fs still covers it`,
    );
  }
}

@Injectable()
export class ConfigurableSandbox extends fromCordis(Sandbox, ConfigurableSandboxProvider, {
  // 上游名 → 令牌：派生字段名就是上游名，`mount` 从派生字段算 deps。
  deps: { [RULES_DEP]: SandboxRules, [LOGGER_DEP]: Logger },
}) {
  // 派生字段是**普通属性**：装配期回填注入走 Object.keys(instance)，# 私有字段不可见。
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, upstreamConfigOf(this.sandboxRules.settings()));
    for (const warning of degradedRuleWarnings(this.sandboxRules.source(), process.platform)) {
      this.logger.warn(warning);
    }
  }
}
