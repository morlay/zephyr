// 清单覆盖判据（设计《npm 发布线》的「验收与验证」2）：发布包的 `publishConfig.exports` 覆盖顶层 `exports` 每个键，
// 且每个出口目标文件都存在。两个调用方共用这一份：`just publish-npm`（发之前守门）与
// `just verify-release`（验收报告），两处的口径不能各自漂移。
// 「缺哪些键」读清单面的 {@link missingPublishedExports}（审计的同一条实现）；这里只加「目标文件存在」。
// 带 `*` 的出口（`./locale/*.json` 这类资源模式）不指某一个文件，判据是「至少一个实际文件匹配」。
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { missingPublishedExports, type PackageManifest } from "../workspace/manifest.ts";

export type { ExportTarget, ExportsMap } from "../workspace/manifest.ts";

/** 一个待判的包：目录用来 `stat` 目标文件。 */
export interface CoveragePackage {
  readonly dir: string;
  readonly manifest: PackageManifest;
}

/** 一个出口目标里的文件路径（字符串目标就是它自己）。 */
export function targetFiles(
  target: string | { readonly types?: string; readonly default?: string } | undefined,
): string[] {
  if (target === undefined) return [];
  if (typeof target === "string") return [target];
  return [target.types, target.default].filter((each): each is string => each !== undefined);
}

async function exists(path: string): Promise<boolean> {
  return await stat(path).then(
    () => true,
    () => false,
  );
}

/** 出口目标是否是资源模式（含 `*`）：这类出口列一个模式，不指某一个文件。 */
export function isExportPattern(target: string): boolean {
  return target.includes("*");
}

/**
 * 把出口模式编译成正则：`*` 匹配一段文件名，其余按字面（`./locale/*.json` → `^\./locale/[^/]*\.json$`）。
 * @param pattern - 清单里的出口目标。
 * @returns 用于逐文件比对的锚定正则。
 */
export function exportPatternRegExp(pattern: string): RegExp {
  const literal = pattern
    .replace(/[.+?^${}()|[\]\\]/gu, "\\$&")
    .split("*")
    .join("[^/]*");
  return new RegExp("^" + literal + "$", "u");
}

/** 包目录里有没有文件匹配该出口模式（只看模式里字面目录那一层）。 */
async function anyFileMatching(dir: string, pattern: string): Promise<boolean> {
  const slash = pattern.lastIndexOf("/");
  const base = slash === -1 ? "" : pattern.slice(0, slash);
  const matched = exportPatternRegExp(pattern);
  const entries = await readdir(join(dir, base)).catch(() => [] as string[]);
  return entries.some((entry) => matched.test(base === "" ? entry : base + "/" + entry));
}

/**
 * 一个包的清单覆盖问题；空数组即通过。
 *
 * 判据是「发布态覆盖开发态的每个键 + 目标文件真的在」：`publishConfig.exports` 是**整体替换**，
 * 少一个键消费方就少一个面；目标文件不在，装出来就是 `Cannot find module`。
 *
 * @param pkg - 包目录与清单。
 * @returns 每条问题一行（带包名与出口键），可直接写给人看。
 */
export async function coverageProblems(pkg: CoveragePackage): Promise<string[]> {
  const problems: string[] = [];
  const name = pkg.manifest.name ?? pkg.dir;
  const missing = missingPublishedExports(pkg.manifest);
  if (missing.length > 0) {
    problems.push(name + ": publishConfig.exports 缺键 " + missing.join(", "));
  }
  for (const [key, target] of Object.entries(pkg.manifest.publishedExports ?? {})) {
    for (const file of targetFiles(target)) {
      if (isExportPattern(file)) {
        if (!(await anyFileMatching(pkg.dir, file))) {
          problems.push(name + ": " + key + " → " + file + " 没有文件匹配");
        }
        continue;
      }
      if (!(await exists(join(pkg.dir, file)))) {
        problems.push(name + ": " + key + " → " + file + " 不存在");
      }
    }
  }
  return problems;
}
