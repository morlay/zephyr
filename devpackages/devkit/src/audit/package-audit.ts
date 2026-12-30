#!/usr/bin/env node
// **单包**的结构性检查（由 `pnpm -r exec` 在包目录里跑）：只判本包能判的，输出一行 JSON 给汇总器。
//
//   - 面边界：本包内相对 import 的落点（root/ui/server 不许互相越界；contract / endpoint 这两个
//     shared 面**不得**反向依赖 ui / server——契约面一旦拖进实现，消费方就被迫连宿主一起装）；
//   - 声明未用：本包声明却没用到的 `@deepseek-ai/*`；
//   - 上游面：本包用到的上游包的 **面**（`pkg#host` / `pkg#client` / `pkg#remote`）——唯一化要跨包汇总。
//
// 目录遍历交给 pnpm（`--filter './packages/*/*'`），这里不自己找包。
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "oxc-parser";
import {
  CONTRACT_ONLY_FACES,
  contractOnlyFaceOf,
  isContractOrEndpointFace,
  isBackendOnlyUpstreamSpecifier,
  isNodeBuiltinSpecifier,
  FACE_EDGES,
  isForbiddenFaceEdge,
  isParentSpecifier,
  isSharedUpstreamFace,
  isTestPath,
  isTestSource,
  isNonFaceFile,
  isGeneratedArtifact,
  isUpstreamSpecifier,
  isUtilUpstreamPackage,
  keepReason,
  packageNameOf,
  dependencyDeclarationViolationsOf,
  undeclaredUsesOf,
  ENGINES_DSH_EXCEPT,
} from "./rules.ts";
import { dshEngineRange } from "../build/package-exports.ts";
import { jsonRecordOf, propertyOf, recordOrEmpty, stringOf, stringRecordOf } from "../shape.ts";
import { manifestFacadeOf, missingPublishedExports } from "../workspace/manifest.ts";
import { remoteFactsOf } from "./remote-claims.ts";
import { clientHalfProblemsOf } from "./client-half.ts";

/** AST 节点（ESTree 形态）。 */
interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

/**
 * 深度遍历 AST。
 * @param node 任意节点。
 * @param visit 命中回调。
 */
/**
 * `exports` 里声明的出口文件（解析成绝对路径）：这些文件豁免「子入口面不许跨面」那条。
 * @param exports - 清单的 `exports` 段。
 * @param cwd - 包目录。
 * @returns 出口文件绝对路径。
 */
function exportEntryPathsOf(exports: unknown, cwd: string): string[] {
  const targets: string[] = [];
  for (const value of Object.values(recordOrEmpty(exports))) {
    const target = typeof value === "string" ? value : stringOf(value, "default");
    if (target !== undefined) targets.push(resolve(cwd, target));
  }
  return targets;
}
/**
 * 判据：值是不是 AST 节点（带字符串 `type`）。
 * @param value - 任意值。
 * @returns 是不是节点。
 */
function isNodeLike(value: unknown): value is AstNode {
  return (
    typeof value === "object" && value !== null && typeof Reflect.get(value, "type") === "string"
  );
}

/**
 * 取一串「键 → 值」的表（不是数组时给空数组）。
 * @param value - 读到的值。
 * @returns 表数组。
 */
function recordsOf(value: unknown): readonly Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item: unknown): item is Record<string, unknown> => {
    return typeof item === "object" && item !== null;
  });
}

/**
 * AST 节点在源文本里的起始偏移。
 * @param node - 节点。
 * @returns 偏移；没有偏移信息时 `undefined`。
 */
function offsetOf(node: unknown): number | undefined {
  const start = propertyOf(node, "start");
  return typeof start === "number" ? start : undefined;
}

/**
 * 偏移 → 1 起的行号（判据要报 `文件:行`，读到报告的人不用再打开文件找）。
 * @param text - 源文本。
 * @param offset - 偏移。
 * @returns 行号。
 */
function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset && index < text.length; index += 1) {
    if (text[index] === "\n") line += 1;
  }
  return line;
}

/**
 * 偏移所在的那一行原文（去掉首尾空白）。
 * @param text - 源文本。
 * @param offset - 偏移。
 * @returns 行原文。
 */
function sourceLineAt(text: string, offset: number): string {
  const start = text.lastIndexOf("\n", offset - 1) + 1;
  const end = text.indexOf("\n", offset);
  return text.slice(start, end < 0 ? text.length : end).trim();
}
function walk(node: unknown, visit: (node: AstNode) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit);
    return;
  }
  if (!isNodeLike(node)) return;
  const typed = node;
  visit(typed);
  for (const [key, value] of Object.entries(typed)) {
    // `source` 不进：`import` / `export` 的说明符由声明分支按**值边与类型边**分开收，
    // 让它再以「字面量」的身份进 `literals`，`import type` 就会被当成运行期引用（唯一化的 owner 判据会因此误判）。
    if (key === "type" || key === "parent" || key === "source") continue;
    walk(value, visit);
  }
}

/** 一处模块引用。 */
interface Occurrence {
  /** 说明符原文。 */
  readonly spec: string;
  /** 1 起的行号。 */
  readonly line: number;
  /** 该行原文（去掉首尾空白）：报告里带上下文。 */
  readonly text: string;
  /** 值位置（`import type` / `export type` 为 `false`：类型只借形状、不进产物）。 */
  readonly value: boolean;
  /**
   * 值位置上取的名字（`import { A as B }` 记 **A**）：判据要按**符号**点名豁免。
   *
   * `*` = 命名空间导入 / `export *` / 副作用导入；`default` = 默认导出；类型位置为空数组。
   */
  readonly symbols: readonly string[];
  /** 动态 `import()` / `require()`。 */
  readonly dynamic: boolean;
}

/** 一个文件的引用。 */
interface FileImports {
  /** 文件路径（面归属与测试路径判定都读它）。 */
  readonly file: string;
  readonly static: ReadonlySet<string>;
  /**
   * 值位置（`import` / 再导出 / 副作用导入；`import type` / `export type` 不算）的说明符。
   *
   * 唯一化的 owner 只认它：`import type` 不建绑定、不占面，理由见 `./rules.ts` 的 owner 口径注释。
   */
  readonly valueStatic: ReadonlySet<string>;
  readonly dynamic: ReadonlySet<string>;
  readonly literals: ReadonlySet<string>;
  /** 逐处的引用（判据要报 `文件:行` 与 import 原文，所以不按说明符去重）。 */
  readonly occurrences: readonly Occurrence[];
  /** 以 `../` 开头的说明符（子入口面纪律：这些面只许 `./` 与包名/出口）。 */
  readonly parentSpecs: readonly string[];
  /** 从 `@deepseek-ai/*` 引进来的**本地名**（`import { A as B }` 记 B）：守卫判据用它认 `implements <上游接口>`。 */
  readonly upstreamLocals: ReadonlySet<string>;
  /** 本文件的**本地名 → 上游说明符**（`fromCordis(上游类)` 的认领顺着它找到上游包）。 */
  readonly upstreamLocalSpecs: ReadonlyMap<string, string>;
  /**
   * 本文件的**本地名 → 导入说明符**（全部来源，含 `@morlay/*` 与相对路径）。
   *
   * 与 {@link upstreamLocalSpecs} 的区别：那个只收 `@deepseek-ai/*`（认领能就地解析的那一支）；
   * 这个收全部——经我们自己的包转出的名字要交给汇总器追链（逐包看不见别的包）。
   */
  readonly importedFrom: ReadonlyMap<string, string>;
  /**
   * 本文件**对外转出**的事实：`export { local as exported } from "<spec>"`。
   *
   * 为什么要它：`ctx.typert.remotes.register(SESSION_CONTROLLER_REMOTE)` 里那个常量常经一两次
   * 本地/跨包转出才到上游产物（`dsh-conversation` → `@morlay/dsh-session/endpoint` →
   * `@deepseek-ai/dsh-api-session-controller/remote`）。没有它，「谁认领了 session 组」在静态上
   * 无从判断——症状是「有行但没装上」这种指错地方的红。
   *
   * 存**对外名**（Map 键）与 `{ local, spec }`（来源名与说明符）：追链要按来源名在下一跳里再找。
   */
  readonly reexports: ReadonlyMap<string, { readonly local: string; readonly spec: string }>;
}

/**
 * 解析一个文件的模块引用。
 * @param file 文件路径。
 * @returns 三类说明符。
 */
async function importsOf(file: string): Promise<FileImports> {
  const text = await readFile(file, "utf8");
  if (file.endsWith(".css")) {
    const literals = new Set(
      [...text.matchAll(/@import\s+(?:url\()?["']([^"']+)["']/gu)].map((m) => m[1] ?? ""),
    );
    return {
      file,
      static: new Set(),
      valueStatic: new Set(),
      dynamic: new Set(),
      literals,
      occurrences: [],
      parentSpecs: [],
      upstreamLocals: new Set(),
      upstreamLocalSpecs: new Map(),
      importedFrom: new Map(),
      reexports: new Map(),
    };
  }
  const { program } = await parse(file, text);
  const staticSpecs = new Set<string>();
  const valueSpecs = new Set<string>();
  const dynamicSpecs = new Set<string>();
  const literals = new Set<string>();
  const occurrences: Occurrence[] = [];
  const parentSpecs: string[] = [];
  const upstreamLocals = new Set<string>();
  const upstreamLocalSpecs = new Map<string, string>();
  const reexports = new Map<string, { local: string; spec: string }>();
  const importedFrom = new Map<string, string>();
  const textOf = (node: unknown): string | undefined => {
    if (node === null || typeof node !== "object") return undefined;
    const value = (node as { value?: unknown }).value;
    return typeof value === "string" ? value : undefined;
  };
  walk(program, (node) => {
    if (
      node.type === "ImportDeclaration" ||
      node.type === "ExportNamedDeclaration" ||
      node.type === "ExportAllDeclaration"
    ) {
      const spec = textOf(propertyOf(node, "source"));
      if (spec !== undefined) {
        staticSpecs.add(spec);
        if (isParentSpecifier(spec)) parentSpecs.push(spec);
        // 导入边：本地名 → 说明符（**全部来源**都记，见 `importedFrom` 的注释）。
        if (node.type === "ImportDeclaration") {
          for (const item of recordsOf(propertyOf(node, "specifiers"))) {
            const name = stringOf(propertyOf(item, "local"), "name");
            if (name !== undefined) importedFrom.set(name, spec);
          }
        }
        if (spec.startsWith("@deepseek-ai/")) {
          for (const item of recordsOf(propertyOf(node, "specifiers"))) {
            const local = propertyOf(item, "local");
            const name = stringOf(local, "name");
            if (name !== undefined) {
              upstreamLocals.add(name);
              upstreamLocalSpecs.set(name, spec);
            }
          }
        }
        // 转出边：`export { X as Y } from "<spec>"` → `Y → spec`（`export *` 不记：没有名字）。
        if (node.type === "ExportNamedDeclaration") {
          for (const item of recordsOf(propertyOf(node, "specifiers"))) {
            const exported = stringOf(propertyOf(item, "exported"), "name");
            // 来源名：`export { A as B }` 的 `A`；`export { default as B }` 的 `default`。
            const local = stringOf(propertyOf(item, "local"), "name") ?? "default";
            if (exported !== undefined) reexports.set(exported, { local, spec });
          }
        }
        // 值边：声明本身不是 `type`，且至少一个说明符不是 `type`；`import "x"` 这类副作用导入也算。
        const declarationKind = propertyOf(node, "importKind") ?? propertyOf(node, "exportKind");
        const specifiers = recordsOf(propertyOf(node, "specifiers"));
        const hasValue = specifiers.some(
          (item) => (item["importKind"] ?? item["exportKind"]) !== "type",
        );
        const value = declarationKind !== "type" && (hasValue || specifiers.length === 0);
        if (value) valueSpecs.add(spec);
        // 值位置上的符号名：豁免按**符号**点名（只按说明符时，一个包有一处正当值边就把它底下
        // 任何值转出都放行了——`export { createUserMessage }` 是这么溜进契约面的）。
        const valueSymbols: string[] = [];
        if (value) {
          for (const item of specifiers) {
            if ((item["importKind"] ?? item["exportKind"]) === "type") continue;
            const kind = item["type"];
            if (kind === "ImportDefaultSpecifier" || kind === "ExportDefaultSpecifier") {
              valueSymbols.push("default");
              continue;
            }
            if (kind === "ImportNamespaceSpecifier" || kind === "ExportNamespaceSpecifier") {
              valueSymbols.push("*");
              continue;
            }
            const imported = propertyOf(item, "imported") ?? propertyOf(item, "local");
            valueSymbols.push(stringOf(imported, "name") ?? "*");
          }
          if (valueSymbols.length === 0) valueSymbols.push("*");
        }
        // 行号与原文取自 `source` 字面量：多行的 `import {\n …\n}` 报的是 `from "…"` 那一行。
        const at = offsetOf(propertyOf(node, "source")) ?? offsetOf(node) ?? 0;
        occurrences.push({
          spec,
          line: lineAt(text, at),
          text: sourceLineAt(text, at),
          value,
          symbols: valueSymbols,
          dynamic: false,
        });
      }
      return;
    }
    if (node.type === "ImportExpression") {
      const spec = textOf(node["source"]);
      if (spec !== undefined) {
        dynamicSpecs.add(spec);
        if (isParentSpecifier(spec)) parentSpecs.push(spec);
        const at = offsetOf(node["source"]) ?? offsetOf(node) ?? 0;
        occurrences.push({
          spec,
          line: lineAt(text, at),
          text: sourceLineAt(text, at),
          value: true,
          symbols: ["*"],
          dynamic: true,
        });
      }
      return;
    }
    if (node.type === "CallExpression") {
      const callee = propertyOf(node, "callee");
      const args = propertyOf(node, "arguments");
      const spec = textOf(Array.isArray(args) ? args[0] : undefined);
      if (
        propertyOf(callee, "type") === "Identifier" &&
        stringOf(callee, "name") === "require" &&
        spec !== undefined
      ) {
        dynamicSpecs.add(spec);
        const at = offsetOf(node) ?? 0;
        occurrences.push({
          spec,
          line: lineAt(text, at),
          text: sourceLineAt(text, at),
          value: true,
          symbols: ["*"],
          dynamic: true,
        });
      }
      return;
    }
    if (node.type === "Literal" || node.type === "TemplateLiteral") {
      const spec = textOf(node);
      if (spec !== undefined) literals.add(spec);
    }
  });
  return {
    file,
    static: staticSpecs,
    valueStatic: valueSpecs,
    dynamic: dynamicSpecs,
    literals,
    occurrences,
    parentSpecs,
    upstreamLocals,
    upstreamLocalSpecs,
    importedFrom,
    reexports,
  };
}

/**
 * 递归列源码文件。
 * @param dir 目录。
 * @returns 文件列表。
 */
async function sourceFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir).catch(() => [] as string[])) {
    if (entry === "node_modules") continue;
    const path = join(dir, entry);
    const info = await stat(path).catch(() => undefined);
    if (info === undefined) continue;
    if (info.isDirectory()) out.push(...(await sourceFiles(path)));
    else if (/\.(ts|tsx|mts|mjs|css)$/u.test(entry)) out.push(path);
  }
  return out;
}

/** 逐包审计的结果：结构化报告（给汇总器）与违规原文（`✗` 行，由调用方打印）。 */
export interface PackageAuditResult {
  readonly report: Record<string, unknown>;
  readonly violations: readonly string[];
}

/**
 * `mise.toml` 的 `[env]` 里 `DEEPSEEK_HARNESS_VERSION` 的值（`engines.dsh` 下界的真源）。
 * @param miseToml - `mise.toml` 原文。
 * @returns 版本串；文件里没有这一行时 `undefined`。
 */
export function harnessVersionOf(miseToml: string): string | undefined {
  const matched = /^\s*DEEPSEEK_HARNESS_VERSION\s*=\s*"([^"]+)"/mu.exec(miseToml);
  return matched?.[1];
}

/**
 * 判据：发布包的 `engines.dsh` 必须与 `mise.toml` 的 `DEEPSEEK_HARNESS_VERSION` 同源
 * （下界 = 那个版本、上界下一 patch 线——与 `devkit build` 的 `dshEngineRange` 同一份公式）。
 *
 * 为什么要有：`engines.dsh` 是 `devkit build` 按环境变量推导写回的，**没有判据盯它同源**——
 * `mise.toml` 升了版本而构建没写回，清单里就留着旧范围，上游装配按旧范围放行/拦截都不会有人发现。
 * `@morlay/dsh-oxc-node` 走独立版本线（`ENGINES_DSH_EXCEPT`）。
 * @param input - 分档、`engines.dsh` 现值与 `mise.toml` 的版本。
 * @returns 违规行（空 = 绿）。
 */
export function enginesDshProblemsOf(input: {
  readonly name: string | undefined;
  readonly releaseMember: boolean;
  readonly enginesDsh: string | undefined;
  readonly harnessVersion: string | undefined;
}): string[] {
  if (!input.releaseMember) return [];
  if (input.name !== undefined && ENGINES_DSH_EXCEPT.has(input.name)) return [];
  const expected = dshEngineRange(input.harnessVersion);
  // `mise.toml` 不在或没写版本：判不了（夹具世界没有仓库根）——不假装绿，也不误红。
  if (expected === undefined) return [];
  if (input.enginesDsh === expected) return [];
  return [
    input.enginesDsh === undefined
      ? "缺 engines.dsh（期望 `" + expected + "`）"
      : "engines.dsh 是 `" +
        input.enginesDsh +
        "`，期望 `" +
        expected +
        "`（下界 = mise.toml 的 DEEPSEEK_HARNESS_VERSION，上界下一 patch 线）",
  ];
}

/**
 * 判一个包（进程内）：只出事实与违规原文，打印与退出码归调用方（内核或脚本入口）。
 * @param cwd - 包目录。
 * @returns 报告与违规。
 */
export async function auditPackage(cwd: string): Promise<PackageAuditResult> {
  const manifest = jsonRecordOf(await readFile(join(cwd, "package.json"), "utf8"), "package.json");
  // 清单面（出口表 / 分档 / 发布态覆盖）只由 `workspace/manifest.ts` 解释。
  const manifestFacade = manifestFacadeOf(manifest);
  // 仓库根（有 `pnpm-workspace.yaml` 的那一层）：根 `devDependencies` 与 catalog 都在那里，判据 D / E 要看它。
  let workspaceRoot: string | undefined = cwd;
  for (;;) {
    const found = await stat(join(workspaceRoot, "pnpm-workspace.yaml"))
      .then((info) => info.isFile())
      .catch(() => false);
    if (found) break;
    const parent = dirname(workspaceRoot);
    if (parent === workspaceRoot) {
      workspaceRoot = undefined;
      break;
    }
    workspaceRoot = parent;
  }
  // 根 `devDependencies` 只对**工作区成员**生效：夹具（`.tmp/**` 那类临时包）不该被真实仓库的根清单判。
  const rootDevDependencies = new Set<string>();
  if (
    workspaceRoot !== undefined &&
    /^(packages|apps|devpackages)[\\/]/u.test(relative(workspaceRoot, cwd))
  ) {
    const rootManifest = jsonRecordOf(
      await readFile(join(workspaceRoot, "package.json"), "utf8"),
      "package.json",
    );
    for (const name of Object.keys(recordOrEmpty(rootManifest.devDependencies))) {
      rootDevDependencies.add(name);
    }
  }
  // 包名（判过是字符串的）：报告与判据里到处都是它。
  const packageName = manifestFacade.name ?? relative(cwd, cwd);
  // **源码含测试**：测试里用到的依赖也算"用了"（`dsh-agent-loop-testkit` 这类只在测试里出现）。
  // **没有 `src/` 的包直接跳过**：那是配置/壳包（如 `dsh-oxc-node`，只有 `register.mjs`），
  // 它的依赖由运行期真实使用，"声明未用"这类源码判据不适用。
  const hasSrc = await stat(join(cwd, "src"))
    .then((s) => s.isDirectory())
    .catch(() => false);

  // 发布包的发布前钩子：**必须**调 `devkit build`（根上有它的 bin，包目录里 `pnpm exec devkit …` 解析得到）。
  // 发布时忘了先构建，发出去的就是旧产物或根本没有 `dist`——这条判据把「记得构建」变成清单的一部分。
  const publishHookProblems: string[] = [];
  if (manifestFacade.releaseMember) {
    const scripts = stringRecordOf(manifest["scripts"]);
    const hook = scripts?.["prepublishOnly"] ?? "";
    if (hook === "") publishHookProblems.push("缺 prepublishOnly");
    else if (!hook.includes("devkit build"))
      publishHookProblems.push("prepublishOnly 没调 devkit build：" + hook);
  }

  // 发布包的 `engines.dsh` 要与 `mise.toml` 的 `DEEPSEEK_HARNESS_VERSION` 同源（判据：`enginesDshProblemsOf`）。
  const harnessVersion =
    workspaceRoot === undefined
      ? undefined
      : harnessVersionOf(await readFile(join(workspaceRoot, "mise.toml"), "utf8").catch(() => ""));
  const enginesDshProblems =
    harnessVersion === undefined
      ? []
      : enginesDshProblemsOf({
          name: manifestFacade.name,
          releaseMember: manifestFacade.releaseMember,
          enginesDsh: manifestFacade.enginesDsh,
          harnessVersion,
        });

  if (!hasSrc) {
    return {
      report: {
        pkg: manifest.name,
        dir: cwd,
        skipped: true,
        publishHookProblems,
        enginesDshProblems,
      },
      violations: [],
    };
  }
  const files = await sourceFiles(join(cwd, "src"));
  const imports = await Promise.all(files.map(importsOf));

  // 端点认领差集的三份原料（判据在 `remote-claims.ts`，规则在 `rules.ts`）。
  // 只看生产代码：测试里装别的域是正当的，不算认领、也不算需求。
  const productionFiles = files.filter((file) => !file.includes(sep + "__tests__" + sep));
  // 类表是**同包跨文件**共享的：`@RemoteGroup()` 无名的那批端点行，组名写在另一个文件的契约类上。
  const remoteClassTable = new Map<string, { group: string; base: string; own: boolean }>();
  /**
   * 本包的**转出事实**：`export { A as B } from "<spec>"` 的 `{ file, exported, local, spec }`。
   *
   * 认领的实参常是常量或类，要经一到几跳转出才到上游产物（`session` / `fileReferences` 两组就是这样）。
   * 逐包收成事实，**追链**由汇总器用全仓索引做（见 `buildUpstreamIndex` / `resolveUpstreamSpecifier`）。
   */
  const reexportFacts: {
    pkg: string;
    file: string;
    exported: string;
    local: string;
    spec: string;
  }[] = [];
  for (const entry of imports) {
    if (entry.file.includes(sep + "__tests__" + sep)) continue;
    for (const [name, reexport] of entry.reexports) {
      reexportFacts.push({
        pkg: String(manifest.name),
        file: relative(cwd, entry.file).split("\\").join("/"),
        exported: name,
        local: reexport.local,
        spec: reexport.spec,
      });
    }
  }
  /**
   * 本包的**出口映射**：`exports` 里指向源码的每一档（`./server` → `src/server/index.ts`）。
   *
   * 追链时「`@morlay/dsh-session/endpoint` 是哪个文件的入口」只能从这里查。
   */
  const exportEntries: { pkg: string; subpath: string; file: string }[] = [];
  const ownPackageName = packageName;
  for (const [subpath, target] of Object.entries(manifestFacade.devExports ?? {})) {
    if (typeof target !== "string") continue;
    // 只收指向本包源码的档（发布面是 `dist/`；仓内的源码面是 `src/`）。
    if (!target.includes("/src/") && !target.startsWith("./src/")) continue;
    exportEntries.push({
      pkg: ownPackageName,
      subpath,
      file: target.replace(/^\.\//u, ""),
    });
  }
  // 每个文件的「本地名 → 上游说明符」：`extends fromCordis(上游类)` 那种**挂载上游类**的认领要顺着它找上游包。
  const upstreamSpecsByFile = new Map(
    imports.map((entry) => [entry.file, entry.upstreamLocalSpecs]),
  );
  /** 每个文件的「本地名 → 导入说明符」：`pendingMounts` 记来源、汇总器追链用。 */
  const importedFromByFile = new Map(imports.map((entry) => [entry.file, entry.importedFrom]));
  const remoteFacts: Awaited<ReturnType<typeof remoteFactsOf>>[] = [];
  for (const file of productionFiles.filter((entry) => /\.(ts|tsx|mts)$/u.test(entry))) {
    const upstreamSpecs = upstreamSpecsByFile.get(file) ?? new Map<string, string>();
    remoteFacts.push(
      await remoteFactsOf(
        relative(cwd, file),
        await readFile(file, "utf8"),
        remoteClassTable,
        // 只认本文件从 **`@deepseek-ai/*` 直接导入**的名字。经我们自己的包转出的（`@morlay/…`）
        // 交给汇总器用全仓追链索引解析——逐包脚本看不到别的包的转出，硬在这里猜只会又一次断链。
        (local) => upstreamSpecs.get(local),
        // pendingMounts 记来源用：本地名 → 导入说明符（全部来源）。
        (local) => importedFromByFile.get(file)?.get(local),
      ),
    );
  }
  const remoteClaims = remoteFacts.flatMap((facts) => facts.claims);
  const remoteDemands = remoteFacts.flatMap((facts) => facts.demands);
  const remoteEdges = remoteFacts.flatMap((facts) => facts.edges);
  const remoteLists = remoteFacts.flatMap((facts) => facts.lists);
  const remoteRemovals = remoteFacts.flatMap((facts) => facts.removals);
  const remoteClasses = remoteFacts.flatMap((facts) => facts.classes);
  const remoteUnknown = remoteFacts.flatMap((facts) => facts.unknown);

  // 判据共用的面根与出口表（面矩阵用 `within` 与 `exportEntryFiles`，A2 用 `faceRoots` / 自引出口）。
  const faceRoots = new Map<string, string>();
  for (const face of CONTRACT_ONLY_FACES) faceRoots.set(face, join(cwd, "src", face));
  const contractRoot = join(cwd, "src", "contract");
  const within = (root: string, target: string): boolean =>
    target === root || target.startsWith(root + sep);
  // `exports` 指向的出口文件：它**就是**收拢共享契约的地方（判它等于判「不该开出口」）。
  const exportEntryFiles = new Set(exportEntryPathsOf(manifestFacade.devExports, cwd));

  // 1) 面边界（判据 `面边界`）：**按面矩阵查表**（`rules.ts` 的 `FACE_EDGES`，出处与理由都在那张表上）。
  //
  //    只判生产代码；两侧都按 `src/<面>/` 的第一段判面，`src/*.ts` 算包根（`root`）。表里没有的组合即违规——
  //    所以「哪一面可以引哪一面」只有一处 truth，判据里不再堆分支。
  /**
   * 文件落在哪个面（矩阵用的名字）：`src/<段>/…` 的段就是面名；`src/*.ts` 是包根（`root`）。
   *
   * 与 `faceOf` 的区别：那个把 `contract` / `endpoint` 并成 `shared`（旧的面分类），矩阵要逐面查表。
   * @param file 文件绝对路径。
   * @returns 面名（`ui` / `client` / `compat` / `endpoint` / `contract` / `server` / `testing` / `root`）。
   */
  const faceNameOf = (file: string): string => {
    const segments = relative(join(cwd, "src"), file).split(sep);
    const head = segments[0] ?? "";
    return segments.length > 1 ? head : "root";
  };
  const faces: string[] = [];
  for (const [index, file] of files.entries()) {
    if (file.includes(sep + "__tests__" + sep)) continue;
    if (file.endsWith(".css")) continue;
    // 豁免：`src/testing/**`（装整应用是职能）与 `exports` 指向的出口文件（它就是收拢共享契约的地方）。
    if (/(^|[\\/])src[\\/]testing[\\/]/u.test(file)) continue;
    if (exportEntryFiles.has(file)) continue;
    const from = faceNameOf(file);
    const entry = imports[index];
    if (entry === undefined) continue;
    for (const spec of [...entry.static, ...entry.dynamic]) {
      if (!spec.startsWith(".")) continue;
      const resolved = join(dirname(file), spec);
      const target = relative(cwd, resolved);
      const to = faceNameOf(resolved);
      // 只判**面与面**（含包根）：`src/commands/**`、`src/build/**` 这类普通子目录不是面，矩阵里没有它们，
      // 也不该被这条判据管（面内私有目录的布局是自己的事）。
      if (!FACE_EDGES.has(to) && to !== "root") continue;
      if (!isForbiddenFaceEdge(from, to)) continue;
      faces.push(from + "→" + to + "  " + relative(cwd, file) + " => " + target);
    }
  }

  // 2) 上游面的 owner（唯一化要跨包汇总；口径与理由见 `./rules.ts` 的「上游包唯一化的 owner 口径」）。
  //
  //    **任何导入都算 owner**（`import type` / `export type` 也算）：某个上游包的某个面，在本仓只许一个包
  //    承载它；要它的形状或值，其余包必须从**承载者的出口**取（类型 `/contract`、值包根、两端共用词汇
  //    `/endpoint`）。类型边虽然不产生运行期依赖，但它同样把「谁负责这个上游面」变模糊——后端代码就是这么
  //    顺着类型边溜进前端的。
  //
  //    **不参与**：纯 util 上游包（`isUtilUpstreamPackage`：没有面就没有 owner）、声明面
  //    （`isSharedUpstreamFace`：`/remote` 是多值登记，多处挂载是设计）。
  //
  //    **`/src/*` 源码子路径按完整说明符计**（`@deepseek-ai/dsh-session-query/src/tracing.ts` 自成一桶）：
  //    汇总器再按**层**判它允不允许（见 `rules.ts` 的「上游复用的两条口径」）：框架组（`zephyr`）直连
  //    无条件允许；其他组只在上游根出口没转出那个文件时允许（`summarize.ts` 的 `isSourceOnlyUpstream`——
  //    品牌铸造如 `src/brand.ts` 是被根出口转出的，不豁免）。
  const upstreams = new Set<string>();
  /**
   * 一个说明符归到哪个 owner 桶：`pkg#face`；`/src/` 源码子路径用**完整说明符**（它自成一类，单独判豁免）。
   * @param spec 说明符原文。
   * @returns owner 桶名；不是上游说明符时 `undefined`。
   */
  const upstreamFaceOf = (spec: string): string | undefined => {
    if (!spec.startsWith("@deepseek-ai/")) return undefined;
    const parts = spec.split("/");
    const name = parts.slice(0, 2).join("/");
    const face = parts[2] ?? "host";
    if (isUtilUpstreamPackage(name) || isSharedUpstreamFace(face)) return undefined;
    return face === "src" ? spec : name + "#" + face;
  };
  /** 生成物缓存（按文件读一次盘）：一次导入一处，同一份文件会被判很多次。 */
  const generatedFileCache = new Map<string, boolean>();
  /**
   * 这个文件是不是**生成物**（首行是生成器头注）。
   * @param file - 文件绝对路径。
   * @returns 生成物则为 true；读不到文件按「不是」处理（手写物受管是默认）。
   */
  async function isGeneratedFileOf(file: string): Promise<boolean> {
    const cached = generatedFileCache.get(file);
    if (cached !== undefined) return cached;
    const text = await readFile(file, "utf8").catch(() => undefined);
    const generated = text !== undefined && isGeneratedArtifact(text);
    generatedFileCache.set(file, generated);
    return generated;
  }

  // **生成物的导入在这条判据里怎么算**（判据的判据：`rules.ts` 的 `isGeneratedArtifact`）：
  // 契约 / 端点面是**上游声明的如实投影**——上游签名里出现谁就得写谁（`dsh-session` 的
  // `ReasoningEffortId` 在 agent 域，而它永远依赖不到 `dsh-agent`）。那不是「抢面」，是投影的必然结果。
  //
  // 所以每个文件先算一次「是不是生成物」，把面分成两份记：
  //   - `upstreams`：**全部**导入（含生成物）——「谁提供这个面」的答案，汇总器用它定承载者；
  //   - `handwrittenUpstreams`：只有**手写物**的导入——唯一化的红名单只数这份（这条判据防的正是
  //     手写绕过承载者；生成物的引用不因此从统计里消失，见下面的 `upstreamImports` 与汇总器的 `·` 行）。
  const generatedFiles = new Map<string, boolean>();
  for (const entry of imports) {
    if (entry.file.includes(sep + "__tests__" + sep)) continue;
    if (!entry.occurrences.some((occurrence) => occurrence.spec.startsWith("@deepseek-ai/")))
      continue;
    generatedFiles.set(entry.file, await isGeneratedFileOf(entry.file));
  }
  const handwrittenUpstreams = new Set<string>();
  for (const [index, entry] of imports.entries()) {
    // 只看**生产代码**：测试里装别的域的上游包是正当的。
    const file = files[index];
    if (file === undefined || file.includes(sep + "__tests__" + sep)) continue;
    // 按**文件**判，不按包判：一个包里既有生成物直连、也有手写直连时，只有前者豁免。
    const handwritten = generatedFiles.get(file) !== true;
    for (const spec of [...entry.static, ...entry.dynamic]) {
      const face = upstreamFaceOf(spec);
      if (face === undefined) continue;
      upstreams.add(face);
      if (handwritten) handwrittenUpstreams.add(face);
    }
  }

  // 2b) **值边**碰到的上游包（装配差集用）：`import` / 再导出 / `import()` 都会把那个包的代码带进来，
  //     `import type` 只借形状——不装面，也就不能算「我们有行在绑它」。粒度是**包**（不是面、不是子路径）：
  //     差集问的是「这个上游包里有没有一行被我们装上了」，包根与子路径同属那个包。
  const upstreamValues = new Set<string>();
  for (const [index, entry] of imports.entries()) {
    const file = files[index];
    if (file === undefined || file.includes(sep + "__tests__" + sep)) continue;
    for (const spec of [...entry.valueStatic, ...entry.dynamic]) {
      if (spec.startsWith("@deepseek-ai/")) upstreamValues.add(packageNameOf(spec));
    }
  }

  // 2c) `@morlay/*` 的每一处导入（层方向判据的原料：框架层不许引上层包）。
  //
  //     **层归属不在这里判**：一个包的层 = 它在 `packages/<组>/` 下的位置，逐包脚本只看得到自己，
  //     所以这里只出事实（说明符 + `文件:行`），红/绿由汇总器按 `report.group` 定（`summarize.ts`）。
  //     任何导入都算（`import type` 也算）：类型边同样是对上层域的认知耦合。测试不判——
  //     测试里装整个应用是正当的（口径同面边界）。
  const morlayImports: { spec: string; at: string }[] = [];
  /**
   * 生产代码里 `@deepseek-ai/*` 的每一处导入（说明符 + `文件:行` + 是不是生成物）：
   * 判「非承载者直连」的原料。
   *
   * **生成物的那几处照样收**（带 `generated`）：判据从「非承载者不许引」变成「非承载者不许**手写**引」
   * 之后，它们的引用不该从统计里消失——汇总器用它们出 `·` 信息行（谁在用这个面），只有红/绿不看它们。
   *
   * 只影响这两条原料：`@morlay/*` 的收集（层方向判据）与上游值边各自另有收集，生成物同样受管。
   */
  const upstreamImports: { spec: string; at: string; generated: boolean }[] = [];
  for (const entry of imports) {
    if (entry.file.includes(sep + "__tests__" + sep)) continue;
    const generated = generatedFiles.get(entry.file) === true;
    for (const occurrence of entry.occurrences) {
      const at = relative(cwd, entry.file) + ":" + String(occurrence.line);
      if (occurrence.spec.startsWith("@morlay/")) morlayImports.push({ spec: occurrence.spec, at });
      if (occurrence.spec.startsWith("@deepseek-ai/")) {
        upstreamImports.push({ spec: occurrence.spec, at, generated });
      }
    }
  }

  // 3) 声明未用：判据全在 `./rules.ts`（原 `trim-deps` 包，已收敛进来）。
  //    AST 里看不到的四类依赖（自引用 / `@types` / scripts 点名 / 清单其它字段点名 / 生成物运行时）
  //    由 `keepReason` 保下来；它返回 `undefined` 的才是能删的。
  const dependencies = Object.keys(manifest.dependencies ?? {});
  const devDependencies = Object.keys(manifest.devDependencies ?? {});
  const peerDependencies = Object.keys(manifest.peerDependencies ?? {});
  const declared = [...dependencies, ...devDependencies, ...peerDependencies];
  const siblings = new Set(declared);
  const used = new Set<string>();
  for (const entry of imports) {
    for (const spec of [...entry.static, ...entry.dynamic, ...entry.literals]) {
      if (
        !spec.startsWith(".") &&
        !spec.startsWith("/") &&
        !spec.startsWith("node:") &&
        !spec.includes("://")
      ) {
        const parts = spec.split("/");
        used.add(spec.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? spec));
      }
    }
  }
  // 清单里**除三份依赖清单之外**的文本：这些字段用字符串点名包（`dsh.desktop` 图标、`remotes` 清单）。
  // **依赖清单本身必须排除**：否则每个依赖名都在文本里"被点名"，`unused` 永远为空——判据失效。
  const manifestText = JSON.stringify(
    Object.fromEntries(
      Object.entries(manifest).filter(
        ([key]) =>
          key !== "dependencies" && key !== "devDependencies" && key !== "peerDependencies",
      ),
    ),
  );
  const scriptsText = JSON.stringify(manifest.scripts ?? {});
  const unused = declared
    .filter(
      (dep) =>
        keepReason({
          name: dep,
          self: packageName,
          used,
          scripts: scriptsText,
          manifest: manifestText,
          siblings,
        }) === undefined,
    )
    .map((name) => ({
      name,
      section: dependencies.includes(name)
        ? "dependencies"
        : devDependencies.includes(name)
          ? "devDependencies"
          : "peerDependencies",
    }));

  // 4) 扩展包（`agent-ex`）的边界：只许用 `contract` / `testing` / `endpoint` 三个入口，
  //    且 ex 之间零依赖。这条只在 `group === "agent-ex"` 时算。
  //    与面边界 / 上游唯一化同口径：**只判生产代码**（测试装整个应用是正当的）；
  //    自引用（`@morlay/<自己>/server`）不算越界——那是包内测试经包名守 `exports`。
  const group = dirname(cwd).split(/[\\/]/u).pop() ?? "";
  const EX_ENTRIES = new Set(["contract", "testing", "endpoint"]);
  const exViolations: string[] = [];
  if (group === "agent-ex") {
    for (const entry of imports) {
      if (entry.file.includes(`${sep}__tests__${sep}`)) continue;
      // **浏览器半（`src/ui/**`）多一个合法入口：别的包的 `ui`**（ui 引 ui 是同一层，不是越界）。
      // 禁的是 ui → root/server：那是把宿主侧实现拖进浏览器包。
      const fromUi = entry.file.includes(`${sep}src${sep}ui${sep}`);
      for (const spec of [...entry.static, ...entry.dynamic]) {
        if (spec.startsWith(`${packageName}/`)) continue;
        const match =
          /^@morlay\/(dsh-[a-z-]+|agent-use|configurable-sandbox|better-session|session-mode|notifications)\/([a-z-]+)$/u.exec(
            spec,
          );
        if (match === null) continue;
        const [, , face] = match;
        if (face === undefined || EX_ENTRIES.has(face)) continue;
        if (fromUi && face === "ui") continue;
        exViolations.push(
          `入口越界：${spec}（${fromUi ? "ui 面" : "非 ui 面"}只允许 contract / testing / endpoint${fromUi ? " / ui" : ""}）`,
        );
      }
    }
    for (const dep of Object.keys(manifest.dependencies ?? {})) {
      if (
        !/^@morlay\/(agent-use|configurable-sandbox|better-session|session-mode|notifications)$/u.test(
          dep,
        )
      )
        continue;
      exViolations.push(`扩展之间互相依赖：${dep}`);
    }
  }

  // 6) 面入口与闭包纪律（判据 A / A2 / B）——**零容忍、无豁免表、不设数字基线**。
  //
  //    规则与理由见 `./rules.ts` 的「面入口纪律」与「端点面的静态闭包」两节。
  //    **一次判完全部、把每一处命中都打出来**（不再「第一处就退」）：零容忍的判据一旦红，工作面就是整份
  //    清单——早退会把「其实还有 20 处」藏在第一处后面，改一处跑一次才发现下一处。
  const violations: string[] = [];
  const report = (message: string): void => {
    violations.push(message);
  };

  /** 违规位置：`文件:行 import 原文`（读到报告的人不用再打开文件）。 */
  const whereOf = (entry: FileImports, occurrence: Occurrence): string =>
    relative(cwd, entry.file) + ":" + String(occurrence.line) + "  " + occurrence.text;

  /**
   * 这条值边上**第一个**取值符号（没有符号则 `undefined`）：零容忍下，任何一个值符号都算违规。
   * @param occurrence 一处模块引用。
   * @returns 符号名。
   */
  const valueSymbolOf = (occurrence: Occurrence): string | undefined => occurrence.symbols[0];

  // A2) 自引用只许 `@morlay/<本包>/contract` 与 `/endpoint`（别的子出口是宿主桶 / 浏览器桶）。
  //
  //     相对路径那一半由判据 1（面矩阵）判，这里只管「自家包名 + 子出口」这一半。
  const SELF_SHARED_EXITS = new Set([packageName + "/contract", packageName + "/endpoint"]);
  for (const entry of imports) {
    const face = contractOnlyFaceOf(entry.file);
    if (face === undefined || isTestPath(entry.file)) continue;
    for (const occurrence of entry.occurrences) {
      const spec = occurrence.spec;
      if (spec !== packageName && !spec.startsWith(packageName + "/")) continue;
      if (SELF_SHARED_EXITS.has(spec)) continue;
      report(
        "面入口：src/" +
          face +
          " 自引只许 `/contract` 与 `/endpoint`（包根 / `/server` / `/ui` / `/client` 是宿主桶或浏览器桶）：" +
          whereOf(entry, occurrence),
      );
    }
  }

  // A) `src/endpoint/**` 的静态闭包（跟 `./` 与 `../contract/**`）里不许出现**上游值边**：
  //    端点 barrel 转出的东西会被每个引它的模块继承，浏览器半就这么被拖进上游运行时。
  //
  //    **按面分**：这条闭包里既有 `src/endpoint/**`（wire 面）也有它引到的 `src/contract/**`。wire 面的
  //    `TYPERT_REMOTE`（wire 描述符常量）是**该面自己的东西**（浏览器半 `$mount` 的是它，宿主半
  //    `remoteDescriptor` 交出去的也是它，两端必须同一份身份）；契约面一条都不许——那里只出类型 / 抽象类 /
  //    令牌。所以放行条件写在**面**这一层，不是一张说明符表。
  const importsByFile = new Map(imports.map((entry) => [entry.file, entry]));
  const endpointClosure = new Set<string>();
  for (const entry of imports) {
    // 用例不进口：判的是 `./endpoint` 出口发出去的那份闭包（口径同 A2 的 `__tests__` 豁免）。
    if (contractOnlyFaceOf(entry.file) !== "endpoint" || isTestPath(entry.file)) continue;
    const faceRoot = faceRoots.get("endpoint") ?? join(cwd, "src", "endpoint");
    const queue = [entry.file];
    while (queue.length > 0) {
      const file = queue.pop();
      if (file === undefined || endpointClosure.has(file)) continue;
      endpointClosure.add(file);
      for (const occurrence of importsByFile.get(file)?.occurrences ?? []) {
        if (!occurrence.spec.startsWith(".")) continue;
        const target = resolve(dirname(file), occurrence.spec);
        if (within(faceRoot, target) || within(contractRoot, target)) queue.push(target);
      }
    }
  }

  /**
   * 端点面允许的那一条上游值边：**wire 描述符常量**（`TYPERT_REMOTE`）。
   *
   * 只对 `src/endpoint/**` 生效。契约面不许：那里只出类型 / 抽象类 / 令牌——把描述符转出契约面，等于让
   * 「只想要一份声明」的消费方连上游运行时一起装。
   * @param entry 文件。
   * @param occurrence 一处模块引用。
   * @returns 是不是允许的 wire 描述符常量。
   */
  const isEndpointWireDescriptor = (entry: FileImports, occurrence: Occurrence): boolean =>
    /(^|[\\/])src[\\/]endpoint[\\/]/u.test(entry.file) &&
    occurrence.symbols.every((symbol) => symbol === "TYPERT_REMOTE");

  for (const file of [...endpointClosure].sort()) {
    const entry = importsByFile.get(file);
    if (entry === undefined) continue;
    for (const occurrence of entry.occurrences) {
      if (occurrence.dynamic || !occurrence.value) continue;
      if (!isUpstreamSpecifier(occurrence.spec)) continue;
      if (isEndpointWireDescriptor(entry, occurrence)) continue;
      const symbol = valueSymbolOf(occurrence);
      if (symbol === undefined) continue;
      report(
        "端点面闭包：src/endpoint 与它引到的 ../contract 里不许出现上游值边（wire 描述符常量除外）：" +
          whereOf(entry, occurrence) +
          "  符号：" +
          symbol,
      );
    }
  }

  /**
   * `vendor/` 下包名 → 包目录（惰性建，一次扫描内复用）。
   */
  let vendorIndex: Map<string, string> | undefined;

  /**
   * 递归索引 `vendor/` 下的包目录（读 `package.json` 的 `name`）。
   * @param dir - 目录绝对路径。
   * @returns 包名 → 目录。
   */
  async function vendorIndexUnder(dir: string, into: Map<string, string>): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (["node_modules", "target", "dist", "lib"].includes(entry.name)) continue;
      const path = join(dir, entry.name);
      if (!entry.isDirectory()) continue;
      const ownManifest = await readFile(join(path, "package.json"), "utf8").catch(() => undefined);
      if (ownManifest !== undefined) {
        const name = /"name"\s*:\s*"([^"]+)"/u.exec(ownManifest)?.[1];
        if (name !== undefined && name.startsWith("@deepseek-ai/")) into.set(name, path);
      }
      await vendorIndexUnder(path, into);
    }
  }

  /**
   * 一个上游说明符指向的**源码文件**。
   *
   * 只解析仓内能直接判的两类：包根（读 `exports["."]`）与 `./src/*` 子路径（直接拼）。
   * 解析不出来就返回 `undefined`——调用方按「判不了」处理（**不静默放行**）。
   * @param specifier - 上游说明符。
   * @returns 源码绝对路径；判不了时 `undefined`。
   */
  async function upstreamSourceOf(specifier: string): Promise<string | undefined> {
    vendorIndex ??= await (async (): Promise<Map<string, string>> => {
      const into = new Map<string, string>();
      // `cwd` 是包目录（`packages/<组>/<包>`）：仓库根在它上三级。
      await vendorIndexUnder(join(cwd, "..", "..", "..", "vendor"), into);
      return into;
    })();
    const parts = specifier.split("/");
    const pkg = parts.slice(0, 2).join("/");
    const subpath = parts.slice(2).join("/");
    const dir = vendorIndex.get(pkg);
    if (dir === undefined) return undefined;
    if (subpath !== "") return join(dir, subpath);
    const pkgManifest = await readFile(join(dir, "package.json"), "utf8").catch(() => undefined);
    if (pkgManifest === undefined) return undefined;
    const target = /"\."\s*:\s*"([^"]+)"/u.exec(pkgManifest)?.[1];
    return target === undefined ? undefined : join(dir, target);
  }

  /*** 已判过的模块 → 是不是「纯值」（只含类型 import 或空）。 */
  const pureModuleCache = new Map<string, boolean>();

  /**
   * 这个上游说明符指向的模块**自身**是不是纯的（不含任何值 import）。
   *
   * 判据：读那个文件的源码，逐条 import / export-from 看有没有**值位置**的说明符。
   * **不按包名判**：`@deepseek-ai/dsh-commands` 的包根照样不是纯的（它 import cordis、别的上游包），
   * 而它的 `src/brand.ts` 是纯的——同一个包两种结论，只有按模块判才区分得开。
   * @param specifier - 上游说明符。
   * @returns 纯则 `true`；读不到源码时 `undefined`（判不了，按不放行处理）。
   */
  async function isPureModule(specifier: string): Promise<boolean | undefined> {
    const sourcePath = await upstreamSourceOf(specifier);
    if (sourcePath === undefined) return undefined;
    const cached = pureModuleCache.get(sourcePath);
    if (cached !== undefined) return cached;
    const source = await readFile(sourcePath, "utf8").catch(() => undefined);
    if (source === undefined) return undefined;
    let pure = true;
    const pattern = /^\s*(import|export)\b([^;]*?)from\s+["\x27]([^"\x27]+)["\x27]/gmu;
    for (const match of source.matchAll(pattern)) {
      const clause = match[2] ?? "";
      // `import type …` / `export type …` 是擦除形态；`import "x"` 副作用导入是值。
      if (/^\s*type\b/u.test(clause)) continue;
      pure = false;
      break;
    }
    // 没有 `from` 的裸副作用导入（`import "x";`）也算值。
    if (pure && /^\s*import\s+["\x27][^"\x27]+["\x27]/mu.test(source)) pure = false;
    pureModuleCache.set(sourcePath, pure);
    return pure;
  }
  // B) 契约 / 端点面的上游值边（含子路径）：**零容忍，没有豁免表**；wire 描述符按面放行（见上）。
  //
  //    值的来源（`rules.ts` 的注释）：承载者包根的**值面**（`@morlay/<承载包>`）、承载者 `/endpoint` 面的
  //    两端共用词汇、契约面自己声明的令牌 + 类型对齐守卫。**不许**在契约 / 端点面直连上游。
  for (const entry of imports) {
    if (!isContractOrEndpointFace(entry.file)) continue;
    for (const occurrence of entry.occurrences) {
      if (occurrence.dynamic || !occurrence.value) continue;
      if (!isUpstreamSpecifier(occurrence.spec)) continue;
      if (isEndpointWireDescriptor(entry, occurrence)) continue;
      // **纯值模块放行**：规范（`HOW_TO_WRITE.md:86`）说契约 / 端点面「只许类型与纯值」。
      // 纯值 = 那个模块自身不含任何值 import（`src/brand.ts` 那样 39 行零 import）。
      // 判据按**模块自身**判、不按包名：同一个包的包根照样红（它 import cordis 与别的上游包）。
      if ((await isPureModule(occurrence.spec)) === true) continue;
      const symbol = valueSymbolOf(occurrence);
      if (symbol === undefined) continue;
      report(
        "契约 / 端点面上游值边（含子路径）：" +
          whereOf(entry, occurrence) +
          "  符号：" +
          symbol +
          "  → 走承载者的出口（值：`@morlay/<承载包>`；类型：`/contract`；两端共用词汇：`/endpoint`）",
      );
    }
  }

  // C) 前后端友好（契约 / 端点面）：这两面是**两端共用**的，出现「前端装不了」的东西就红。
  //
  //    ① 上游值边 —— 判据 A / B 已判（零容忍、无豁免表）；
  //    ② `node:` 内置模块（任何形态，含 `import type`）：类型面出现它，说明这一面设计上就贴了宿主；
  //    ③ 后端专属上游包（`BACKEND_ONLY_UPSTREAM_PREFIXES`）的**运行期**形态：子进程 / 原生模块 / 执行器 / cordis 运行期。
  //
  //    口径：只判生产代码（`__tests__/**` 不进口）；闭包等于「所有 contract 面文件 ∪ endpoint 面闭包」——
  //    面入口纪律（A2）与 `shared→face` 已把这两面的相对导入关在 `./` 与 `../contract/**` 里，所以这两集合就是
  //    发出去的闭包。命中全列（与 A / A2 / B 同一个 `violations`）。
  //
  //    **`_internal/` 不判（`rules.ts` 的 `NON_FACE_DIRS`，与 `face-is-generated.ts` 同一个常量）**：
  //    面只许生成物，生成器产不出的手写契约只有一个合法的家——面里的 `_internal/`。住在那儿的是**宿主专属**
  //    的契约：`WebServer` 接宿主连接（那两条 `node:` 全是 `import type`，产物里擦除），`AppEnv` 给部署根
  //    （`join` 只在宿主行会调到的 `cacheDirOf` 里）。「前端装不了」问的是「前端会当值引的那份里贴了宿主」——
  //    这两份不是那一份。
  //    判据 A 要求把手写契约搬进 `_internal/`，判据 B 就不该再对搬进去的东西报红：同一条事实被两条规则各说
  //    一遍，只会互相打脸。豁免**只给** `_internal/` 这类不算面的子目录——面上非 `_internal`（生成物）出现
  //    `node:` 才是真问题：它会被前端引。
  for (const entry of imports) {
    if (!isContractOrEndpointFace(entry.file) || isNonFaceFile(entry.file)) continue;
    for (const occurrence of entry.occurrences) {
      if (isNodeBuiltinSpecifier(occurrence.spec)) {
        report(
          "前后端友好：契约 / 端点面里出现 `node:` 内置模块（前端装不了）：" +
            whereOf(entry, occurrence),
        );
      }
      if (occurrence.value && isBackendOnlyUpstreamSpecifier(occurrence.spec)) {
        report(
          "前后端友好：契约 / 端点面里出现后端专属上游包的运行期形态（" +
            "rules.ts 的 BACKEND_ONLY_UPSTREAM_PREFIXES）：" +
            whereOf(entry, occurrence),
        );
      }
    }
  }

  // ⑤ **契约面不许手写投影**：投影契约一律由生成器产，手写只允许出现在实现上。
  //
  // 口径（框架层红线④）：上游有服务面 ⇒ 面由 `@local/contract-generator` 按
  // `vendor/deepseek-harness/package-exports.json` 的 `contextServices` 投影出来。三种形态：
  //   a. **生成物**（首行 `// @generated`）→ 免：类与 import 是同一次投影的两面，加守卫是同义反复
  //      （19 个 endpoint + 27 个 contract 的守卫早已按这个理由删掉）。
  //   b. **本仓自造**（上游没有这个服务，是另立的能力）→ 允许手写，但文件里必须有一行
  //      `契约归属：本仓自造`，且**不许写覆盖守卫**（没有可比对象，写了是假守卫）。
  //   c. **待生成**（上游有这个面、生成器还读不到）→ 文件里必须有一行
  //      `契约归属：待生成 —— <缺哪条事实>`：把缺口写成一行可查的账，销账条件就是「本文件删除」。
  //      **没有「记了债就免」这一档**——那等于承认契约可以手写。
  //
  // 为什么独立一遍：手写契约正住在 `_internal/`，而上面那遍按「面入口纪律」把 `_internal/` 整枝跳过了。
  //
  // **只判框架层（`zephyr` 组）**：能力层的面上只剩生成物；剩下的 6 份手写契约（`sandbox-file` /
  // `sandbox-rules`、`context-assembler` / `session-mode` / `session-scope`、`session-agent-control`）
  // 在扩展层（`packages/agent-ex` 的 `configurable-sandbox` / `session-mode` / `session-rdb`），是本仓
  // 自造契约（上游 `package-exports.json` 的 `contextServices` 里没有这些名字）——不是「投影」，不归这条判据。
  if (group === "zephyr") {
    for (const entry of imports) {
      if (!isContractOrEndpointFace(entry.file)) continue;
      const contractText = await readFile(entry.file, "utf8");
      if (isGeneratedArtifact(contractText)) continue;
      // **空体类（`{}`）是令牌不是契约面**：没有成员就没有「投影」可言。
      const faceNames = [
        ...contractText.matchAll(/export abstract class (\w+)[^{]*\{([\s\S]*?)\n?\}/gu),
      ]
        .filter((match) => (match[2] ?? "").trim() !== "")
        .map((match) => match[1] ?? "");
      if (faceNames.length === 0) continue;
      const ownership = /契约归属：\s*(本仓自造|待生成)/u.exec(contractText)?.[1];
      if (ownership === undefined) {
        report(
          "契约面不许手写投影：" +
            relative(cwd, entry.file) +
            "  的 `" +
            faceNames.join(" / ") +
            "` 是手写契约。上游有这个服务面 → 由生成器产（`devpackages/contract-generator/src/domains.ts` 加 owner；" +
            "读不到声明就补 `facts` / `project`）；上游没有 → 文件里写 `契约归属：本仓自造` 并删掉任何覆盖守卫。",
        );
        continue;
      }
      if (ownership === "本仓自造" && /Assert(?:CoveredStrict|WireFace)</u.test(contractText)) {
        report(
          "自造契约不写覆盖守卫：" +
            relative(cwd, entry.file) +
            "  的 `" +
            faceNames.join(" / ") +
            "` 声明了 `契约归属：本仓自造`（上游没有这个面），却仍写了 `AssertCoveredStrict` / `AssertWireFace`：" +
            "没有可比对象时那种守卫只会永远绿着骗人。",
        );
      }
    }
  }

  // D) **用了但没声明**（3)「声明未用」的反面）：裸说明符必须在**对应区段**声明。
  //
  //    分区段是清单语义本身：生产文件（`src/**`，排除 `__tests__` 与 `src/testing`）要 `dependencies` 或
  //    `peerDependencies`（装发布包的人拿到的就是这两份）；测试文件要 `devDependencies`（或 `dependencies`）。
  //    **声明位置不对也算违规**：生产文件用一个只声明在 `devDependencies` 的包，本仓 install 后能跑，用户装
  //    发布包时那个 import 解析不到。
  //
  //    为什么这条要单独一条判据：没有它，`devDependencies` 就是「谁想加就加、加了也不会错」的自由区——测试里
  //    随手 import 一个上游包 / 别人的包，既不算未用（它真被 import 了），也不算未声明（没人看这一面），于是
  //    owner 边界（`rules.ts` 的「非承载者不许直连上游」）在测试文件里被整体绕开。
  //
  //    口径：`import type` / `export type` **也算**（与 owner 判据同口径：它同样建立认知耦合）；`node:` /
  //    相对路径 / `#` 内部导入 / 协议说明符（`virtual:` 这类）不是外部依赖，不判；自引用
  //    （`@morlay/<本包>`，`keepReason` ② 的那一类）不判——它不是外部依赖。
  const undeclaredUses = undeclaredUsesOf({
    self: packageName,
    sections: { dependencies, devDependencies, peerDependencies },
    uses: imports.flatMap((entry) =>
      entry.occurrences.map((occurrence) => ({
        file: entry.file,
        specifier: occurrence.spec,
        line: occurrence.line,
        text: occurrence.text,
      })),
    ),
  });
  for (const use of undeclaredUses) {
    // 测试文件用**根 devDependencies** 或**本包 peerDependencies** 里的包不算「没声明」：前者由根 install 提供，
    // 后者由 `autoInstallPeers` 装进根；子包再写一遍只是把同一件事记两次（判据 E 已经禁止重复声明）。
    // 生产文件不享受这条豁免：发布包里拿不到根 devDependencies。
    const testOnly = use.uses.every((item) => isTestSource(item.file));
    if (testOnly && (rootDevDependencies.has(use.name) || peerDependencies.includes(use.name)))
      continue;
    const first = use.uses[0];
    report(
      "用了但没声明：" +
        use.name +
        "  " +
        use.problem +
        "  （" +
        String(use.uses.length) +
        " 处，首处 " +
        (first === undefined
          ? ""
          : relative(cwd, first.file) + ":" + String(first.line) + "  " + first.text) +
        "）",
    );
  }
  // 7) deps 键不写字面量：`"remote:<组>"` / `"remote.<组>"` 一律由 `remoteNamespaceKey(组名)` 给出。
  // 判据 E：依赖声明只有两种合法形态（版本只走 workspace / catalog；不在 devDependencies 重复根 devDependencies 与本包 peerDependencies）。
  // 判据的家在 `./rules.ts` 的 `dependencyDeclarationViolationsOf`。
  for (const violation of dependencyDeclarationViolationsOf(manifest, { rootDevDependencies })) {
    report(
      "依赖声明：" +
        violation.section +
        " " +
        violation.name +
        " = " +
        violation.range +
        "  " +
        violation.problem,
    );
  }
  //    只盯 `export const` 的判据会漏掉字面量——它们是同一件事的第二种写法，同样是「第二个 home」。
  //    判据的家在 `zephyr-app/src/client/remote/dynamic-face.ts` 的 `remoteNamespaceKey` 注释里。
  const remoteLiterals: string[] = [];
  for (const file of files) {
    if (isTestPath(file) || file.endsWith(".css")) continue;
    // 两个「名字怎么算」的定义处豁免：`dynamic-face.ts` 的 `remoteNamespaceKey` 是名字的算处，
    // `remote.service.ts` 的 `publishNamespace` 是注册侧的另一半（`"remote." + namespace` 就在它里面）。
    if (/(^|[\\/])(dynamic-face|remote\.service)\.ts$/u.test(file)) continue;
    const text = await readFile(file, "utf8");
    // **先剥注释再判**：注释里引这个名字（「上游等 `remote.agentTeams` 这个名字」）是说明，不是字面量。
    // review 抓到过反面：为了过判据去改文档措辞，而不是让判据剥注释。
    const code = text
      .replace(/\/\*[\s\S]*?\*\//gu, "")
      .split("\n")
      .map((line) => line.replace(/(^|[^:])\/\/.*$/u, "$1"))
      .join("\n");
    // 服务键名 0.4 起用 `:`（`remote:<组>`），旧 `.` 仍兼容；两种写法的字面量都算第二个 home。
    for (const match of code.matchAll(/["']remote[.:][A-Za-z][\w.]*["']/gu)) {
      remoteLiterals.push(relative(cwd, file) + "  " + match[0]);
    }
  }

  // 8) `publishConfig.exports` 的键集合必须覆盖顶层 `exports` 的每个键（它是**整体替换**）：
  //    漏一个键 = 发布包少一个面。清单由 `devkit build` 写回，但手写态/构建没跑过时会出现这种漏。
  const publishExportGaps = missingPublishedExports(manifestFacade).map((key) => `缺 ${key}`);

  // 10) client 半的三条判据：`dsh.client` 与 `src/dsh-bundle.client.ts` 成对、不声明转译器注入的运行时、
  //     `dsh.client.external` 只信显式声明。规则家 `./client-half.ts`，规范见 `CLIENT_BUILD.md`。
  for (const problem of await clientHalfProblemsOf({ cwd, manifest, name: manifestFacade.name })) {
    report("client 半：" + problem);
  }

  // 9) **「注释里的措辞有没有过期」不做成判据**：试过「已废弃 / 已删除 / 被 X 取代」，3 处命中全是
  //     「原因果说明」（「旧 zephyr 的行作用域在新模型里已删除」正是在解释现在为什么这么写）。
  return {
    report: {
      pkg: manifest.name,
      exViolations,
      remoteLiterals,
      publishExportGaps,
      publishHookProblems,
      enginesDshProblems,
      // 端点认领差集的原料（判据与规则在 `remote-claims.ts` / `rules.ts`，差集在 `summarize.ts` 里算）。
      remoteClaims,
      remoteDemands,
      remoteEdges,
      remoteLists,
      remoteRemovals,
      remoteClasses,
      remoteUnknown,
      // 认领只拿到本地名的那些（汇总器用全仓追链索引追到上游产物）。
      remotePendingMounts: remoteFacts.flatMap((facts) => facts.pendingMounts),
      // 本包的转出事实与出口映射（追链的两份原料）。
      reexports: reexportFacts,
      exportEntries,
      // `--write` 要写回的就是这个目录。
      dir: cwd,
      // 包所在组（`packages/<group>/<name>`）：层就是它（`rules.ts` 的 `isFrameworkGroup` 等按它判）；
      // 汇总器拿它判唯一化的按层豁免、层方向与承载者——逐包脚本自己判不了层。
      group: dirname(cwd).split(/[\\/]/u).pop() ?? "",
      faces,
      // 全部导入（含生成物）：唯一化的 owner 桶与「谁提供这个面」的答案。
      upstreams: [...upstreams],
      // 只数手写物的那一份：唯一化的红名单只看它（生成物是上游声明的如实投影，不算抢面）。
      handwrittenUpstreams: [...handwrittenUpstreams],
      // 值边碰到的上游包（上游装配差集的原料：哪些上游包被这个包的源码真的绑着）。
      upstreamValues: [...upstreamValues],
      morlayImports,
      upstreamImports,
      unused,
    },
    violations,
  };
}

/**
 * 脚本入口（手动跑单包判据用；`devkit audit` 的进程内编排不经过它）：一行 JSON 走 stdout，
 * 违规一行一处 `✗` 走 stderr。
 * @returns 退出码（有违规为 1）。
 */
async function main(): Promise<number> {
  const { report, violations } = await auditPackage(process.cwd());
  // **用 `process.exitCode` 而不是 `process.exit`**：这行 JSON（几十 KB）走的是异步写，`process.exit`
  // 会在 pipe 缓冲（64 KiB）没排空时就把进程掐掉——汇总器收到半截 JSON，报「不是合法 JSON」而不是判据结果。
  process.stdout.write(JSON.stringify(report) + "\n");
  for (const message of violations) console.error("✗ " + message);
  return violations.length > 0 ? 1 : 0;
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) process.exitCode = await main();
