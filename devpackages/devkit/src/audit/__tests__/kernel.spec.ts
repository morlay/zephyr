// 审计内核的接缝：判据能在进程内被调用（不经子进程 / JSON 管道）、报告骨架与「判据没跑起来不算通过」只有一处。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { runGlobalChecks } from "../kernel.ts";
import { auditPackage } from "../package-audit.ts";
import { createAuditReporter } from "../report.ts";
import { stringListOf } from "../../shape.ts";
import { packageReportFrom, summarizeAudit } from "../summarize.ts";

/** 收 stdout / stderr 行（内核的输出口可注入）。 */
function capture() {
  const lines: string[] = [];
  const errors: string[] = [];
  return {
    lines,
    errors,
    output: {
      log: (line: string) => lines.push(line),
      error: (line: string) => errors.push(line),
    },
  };
}

async function makeDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "devkit-kernel-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

describe("报告骨架：✓ / ✗ 与「判据没跑起来不算通过」只有一处", () => {
  test("判到的输入是 0：判据没跑起来，记失败且不打 ✓", () => {
    const { lines, errors, output } = capture();
    const reporter = createAuditReporter(output);
    reporter.check({
      name: "部署值读点",
      heading: "部署值读点（判 0 个生产文件）",
      scanned: 0,
      emptyReason: "一个文件都没判到",
      details: [],
    });
    expect(errors).toEqual(["✗ 部署值读点：一个文件都没判到（判据没跑起来，别当通过）"]);
    expect(lines).toEqual([]);
    expect(reporter.failed).toBe(1);
  });

  test("有输入无违规：✓ 标题行，不计失败", () => {
    const { lines, errors, output } = capture();
    const reporter = createAuditReporter(output);
    reporter.check({
      name: "部署值读点",
      heading: "部署值读点（判 3 个生产文件）",
      scanned: 3,
      emptyReason: "一个文件都没判到",
      details: [],
    });
    expect(lines).toEqual(["✓ 部署值读点（判 3 个生产文件）"]);
    expect(errors).toEqual([]);
    expect(reporter.failed).toBe(0);
  });

  test("有违规：✗ 标题行 + 四格缩进的明细块（多行块逐行缩进）", () => {
    const { lines, output } = capture();
    const reporter = createAuditReporter(output);
    reporter.check({
      name: "目录名一致性",
      heading: "目录名 = 包名去 scope（判 1 个包）",
      scanned: 1,
      emptyReason: "一个包都没判到",
      details: ["packages/agent/x\n  ↳ 包名是 @morlay/y：目录该改名成 y"],
    });
    expect(lines).toEqual([
      "✗ 目录名 = 包名去 scope（判 1 个包）",
      "    packages/agent/x",
      "      ↳ 包名是 @morlay/y：目录该改名成 y",
    ]);
    expect(reporter.failed).toBe(1);
  });
});

describe("内核可被进程内调用", () => {
  test("空扫描：每条判据都按「判据没跑起来」判失败（不早退、不假绿）", async () => {
    const root = await makeDir();
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "@local/fixture", private: true }) + "\n",
    );
    // 自己的 workspace 根（`scanPackageDirs` 经 pnpm 的递归取包列表：0 个包即空扫描）与空的 `packages/` 目录。
    await writeFile(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*/*"\n');
    await mkdir(join(root, "packages"), { recursive: true });
    const { errors, output } = capture();
    const failed = await runGlobalChecks(root, { output });
    expect(failed).toBe(true);
    expect(errors).toContain("✗ 部署值读点：一个文件都没判到（判据没跑起来，别当通过）");
    expect(errors).toContain("✗ 文档判据：一份 md 都没扫到（判据没跑起来，别当通过）");
    expect(errors).toContain("✗ 目录名一致性：一个包都没判到（判据没跑起来，别当通过）");
  });

  test("空输入的一份包报告进汇总：判据没跑起来，退出码非 0", async () => {
    const root = await makeDir();
    const { errors, output } = capture();
    const code = await summarizeAudit({
      reports: [],
      write: false,
      assembly: false,
      workspace: root,
      output,
    });
    expect(code).toBe(1);
    expect(errors.some((line) => line.includes("没有任何包报告：判据没跑起来"))).toBe(true);
  });

  test("逐包判定 → 汇总报告：进程内两步给出与子进程入口一致的判定", async () => {
    const root = await makeDir();
    const dir = join(root, "packages", "agent", "x");
    await mkdir(join(dir, "src", "ui"), { recursive: true });
    await mkdir(join(dir, "src", "server"), { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify(
        { name: "@morlay/x", private: true, type: "module", dependencies: {} },
        null,
        2,
      ) + "\n",
    );
    await writeFile(join(dir, "src/server/b.ts"), "export const b = 1;\n");
    await writeFile(
      join(dir, "src/ui/a.ts"),
      'import { b } from "../server/b.ts";\nexport const a = b;\n',
    );
    const audit = await auditPackage(dir);
    const reportFaces = stringListOf(audit.report, "faces") ?? [];
    expect(
      reportFaces.some((line) => line.startsWith("ui→server")),
      "逐包内核要判出面边界违规：" + reportFaces.join(" | "),
    ).toBe(true);
    const { lines, output } = capture();
    const code = await summarizeAudit({
      reports: [packageReportFrom(audit.report)],
      write: false,
      assembly: false,
      workspace: root,
      output,
    });
    expect(code).not.toBe(0);
    expect(lines.some((line) => line.startsWith("✗ 面边界（"))).toBe(true);
  });
});
