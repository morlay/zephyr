// 「主题契约生成物与上游样式表一致」判据的自测：两件事必须同时成立。
//
// ① **没有 `vendor/` 树的根要跳过**（夹具根上没有上游只读副本，抛 ENOENT 或报红都是假信号）；
// ② 有 vendor 树时照旧——缺生成物 / 与源不一致都红（判据不能被「跳过」放成永绿）。
//
// 夹具按 `THEME_STYLESHEETS` / `THEME_RUNTIME_SOURCES` 常量现造路径：上游增删样式表时夹具自动跟随，
// 不会因为测试里手抄了一份路径清单而先失去覆盖。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import {
  GENERATED_PATH,
  GENERATED_VALUES_PATH,
  renderThemeTokens,
  renderThemeValues,
  THEME_RUNTIME_SOURCES,
  THEME_STYLESHEETS,
  upstreamThemeTokenDefaults,
  upstreamThemeTokenNames,
} from "@local/theme-generator";
import { renderGlossaryMap } from "../../docs/glossary-map.ts";
import { runGlobalChecks } from "../kernel.ts";
import { themeGeneratedCheck } from "../theme-generated.ts";

/** 夹具里的主题样式表：一个浅色 + 一个深色的最小声明。 */
const CSS = [
  ":root { --dsw-alias-bg-base: #ffffff; }",
  "body[data-ds-dark-theme] { --dsw-alias-bg-base: #000000; }",
].join("\n");

/** 夹具里的运行期源文件：只抽字符串字面量里的变量名。 */
const RUNTIME = 'export const hairlines = ["--dsh-hairline-width"];\n';

/**
 * 造一棵临时根。
 * @param files - 相对路径 → 内容。
 * @returns 根（绝对路径）。
 */
async function makeTree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "devkit-theme-generated-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

/**
 * 造一棵**有 vendor 树**的夹具根：8 张样式表 + 运行期源文件都按常量落盘。
 * @returns 根（绝对路径）。
 */
async function makeVendorRoot(): Promise<string> {
  const files: Record<string, string> = {};
  for (const file of THEME_STYLESHEETS) files[file] = CSS;
  for (const file of THEME_RUNTIME_SOURCES) files[file] = RUNTIME;
  return makeTree(files);
}

/**
 * 按夹具根的上游源渲染出**正确**的两份生成物全文（契约树 / 名字树 + 浅 / 深值树）。
 * @param root - 夹具根。
 * @returns 生成物路径 → 文本。
 */
async function renderExpected(root: string): Promise<readonly (readonly [string, string])[]> {
  const names = await upstreamThemeTokenNames(root);
  const defaults = await upstreamThemeTokenDefaults(root);
  return [
    [GENERATED_PATH, renderThemeTokens(names, defaults)],
    [GENERATED_VALUES_PATH, renderThemeValues(names, defaults)],
  ];
}

describe("主题契约生成物与上游源一致", () => {
  test("没有 vendor 树：跳过（不抛、不假红）", async () => {
    const root = await makeTree({
      "pnpm-workspace.yaml": 'packages:\n  - "packages/*/*"\n',
      ".agents/GLOSSARY.md": "# 术语表\n\n- **夹具**：一条测试用的词。\n",
    });
    await writeFile(join(root, ".agents/GLOSSARY-MAP.md"), await renderGlossaryMap(root));
    expect(await themeGeneratedCheck(root)).toEqual({ kind: "skipped" });
    // 集成面：整条 `generated-docs` 判据在这棵夹具根上是绿的（跳过而不是报「缺生成物」）。
    const lines: string[] = [];
    const errors: string[] = [];
    const failed = await runGlobalChecks(root, {
      only: ["generated-docs"],
      output: { log: (line) => lines.push(line), error: (line) => errors.push(line) },
    });
    expect(errors, "跳过的子项不该报错").toEqual([]);
    expect(failed, "夹具的其余生成物一致时整条判据该通过").toBe(false);
    expect(lines.join("\n")).toContain("没有 vendor 树，跳过");
  });

  test("有 vendor 树：与源一致零违规；手改或源变了都报「不一致」；缺生成物报「缺少生成物」", async () => {
    const root = await makeVendorRoot();
    const expected = await renderExpected(root);
    // ① 两份生成物都是刚渲染出来的那份 → 零违规。
    for (const [path, content] of expected) await makeTreeFile(root, path, content);
    expect(await themeGeneratedCheck(root)).toEqual({ kind: "checked", violations: [] });
    // ② 手改任一生成物（多一个换行）→ 不一致（两份都守）。
    for (const [path, content] of expected) {
      await makeTreeFile(root, path, content + "\n");
      const tamperedOne = await themeGeneratedCheck(root);
      expect(tamperedOne.kind).toBe("checked");
      expect(
        tamperedOne.kind === "checked" ? tamperedOne.violations.join("\n") : "",
        path,
      ).toContain(`${path} 与上游主题样式表不一致`);
      await makeTreeFile(root, path, content);
    }
    // ③ 上游多声明一个变量（生成物没重生成）→ 同样不一致。
    const stylesheet = THEME_STYLESHEETS[0] ?? "";
    await makeTreeFile(root, stylesheet, CSS + "\n:root { --dsw-alias-new-token: #123456; }\n");
    const stale = await themeGeneratedCheck(root);
    expect(stale.kind === "checked" ? stale.violations.join("\n") : "").toContain(
      "与上游主题样式表不一致",
    );
    // ④ 任一生成物不在盘上 → 缺少生成物（路径写清是哪一个）。
    for (const [path, content] of expected) {
      await makeTreeFile(root, path, content);
      await rm(join(root, path), { force: true });
      const missing = await themeGeneratedCheck(root);
      expect(missing.kind === "checked" ? missing.violations.join("\n") : "", path).toContain(
        `缺少生成物：${path}`,
      );
    }
  });
});

/**
 * 写 / 覆盖夹具里的一个文件。
 * @param root - 夹具根。
 * @param path - 相对路径。
 * @param content - 全文。
 */
async function makeTreeFile(root: string, path: string, content: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
}
