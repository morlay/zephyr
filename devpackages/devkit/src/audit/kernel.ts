// 审计内核（进程内）：逐包采集 → 根汇总 → 全仓判据，报告、失败计数与退出码收在这一处。
// `cli.ts` 的 `audit` 直接调 `runAudit`（不再 spawn 同包内脚本）；`package-audit.ts` / `summarize.ts` 的脚本入口只做参数翻译。
import { workspacePackages } from "../workspace/packages.ts";
import { GLOBAL_CHECKS } from "./global-checks.ts";
import { auditPackage, type PackageAuditResult } from "./package-audit.ts";
import { createAuditReporter, type AuditOutput, type AuditReporter } from "./report.ts";
import { packageReportFrom, summarizeAudit, type PackageReport } from "./summarize.ts";

/** 逐包扫描的并发度（每个包 ~1s；与 pnpm 默认的 workspace 并发同量级）。 */
const AUDIT_CONCURRENCY = 8;

/** `runAudit` 的选项：仓库根、`--write` / `--assembly` 等参数，以及可注入的输出口。 */
export interface RunAuditOptions {
  readonly root: string;
  readonly args?: readonly string[];
  readonly output?: Partial<AuditOutput>;
  readonly reporter?: AuditReporter;
}

/** 全仓判据的选项：可注入输出口与报告器；`only` 只跑指定 `id` 的判据（单条排查与夹具用例）。 */
export interface GlobalChecksOptions {
  readonly output?: Partial<AuditOutput>;
  readonly reporter?: AuditReporter;
  readonly only?: readonly string[];
}

/** 一包的结果：报告与违规原文。 */
interface ScannedPackages {
  readonly reports: readonly PackageReport[];
  readonly violations: readonly string[];
}

/**
 * 逐包扫描（进程内并发）：红了也把剩下的包跑完，命中全列——零容忍的判据一次只报一个包的红，
 * 工作面就不全了。违规一行一处 `✗` 走 stderr（与原逐包子进程的 stderr 直通同口径）。
 * @param root - 仓库根。
 * @param output - 输出口。
 * @returns 报告（按包名序）与违规原文（按包名序）。
 */
async function scanPackages(root: string, output: AuditOutput): Promise<ScannedPackages> {
  const packages = await workspacePackages(root);
  const slots: (PackageAuditResult | undefined)[] = [];
  let nextIndex = 0;
  /** 取下一个包的下标（并发 worker 之间只共享这一个计数器）。 */
  const takeIndex = (): number => {
    const index = nextIndex;
    nextIndex += 1;
    return index;
  };
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = takeIndex();
      const pkg = packages[index];
      if (pkg === undefined) return;
      slots[index] = await auditPackage(pkg.dir);
    }
  };
  const workers = Math.min(AUDIT_CONCURRENCY, Math.max(packages.length, 1));
  await Promise.all(Array.from({ length: workers }, worker));
  const reports: PackageReport[] = [];
  const violations: string[] = [];
  for (const outcome of slots) {
    if (outcome === undefined) continue;
    reports.push(packageReportFrom(outcome.report));
    violations.push(...outcome.violations);
  }
  for (const message of violations) output.error("✗ " + message);
  return { reports, violations };
}

/**
 * 跑全仓判据（进程内）：每条判据的 `AuditCheck` 都经同一个报告骨架打印；不早退（全部跑完再汇总）。
 * @param root - 仓库根。
 * @param options - 输出口 / 报告器与 `only` 过滤。
 * @returns 这一趟是否新增了失败（空扫描、违规都算）。
 */
export async function runGlobalChecks(
  root: string,
  options: GlobalChecksOptions = {},
): Promise<boolean> {
  const reporter = options.reporter ?? createAuditReporter(options.output);
  const before = reporter.failed;
  const selected =
    options.only === undefined
      ? GLOBAL_CHECKS
      : GLOBAL_CHECKS.filter((check) => options.only?.includes(check.id) === true);
  for (const check of selected) {
    const results = await check.run(root);
    for (const result of results) reporter.check(result);
  }
  return reporter.failed > before;
}

/**
 * 审计（进程内）：逐包采集 → 根汇总（`--write` / `--assembly` 原样交给汇总器）→ 全仓判据 → 退出码。
 * 全部判据跑完再汇总退出码：先跑第一条失败就返回会让其余判据的红挡在报告之外。
 * @param options - 仓库根、参数与输出口。
 * @returns 退出码（全绿 0；有失败 1）。
 */
export async function runAudit(options: RunAuditOptions): Promise<number> {
  const args = options.args ?? [];
  const reporter = options.reporter ?? createAuditReporter(options.output);
  const scan = await scanPackages(options.root, reporter.output);
  const reportCode = await summarizeAudit({
    reports: scan.reports,
    write: args.includes("--write"),
    assembly: args.includes("--assembly"),
    workspace: options.root,
    reporter,
  });
  const globalFailed = (await runGlobalChecks(options.root, { reporter })) ? 1 : 0;
  if (globalFailed !== 0) return globalFailed;
  if (reportCode !== 0) return reportCode;
  return scan.violations.length > 0 ? 1 : 0;
}
