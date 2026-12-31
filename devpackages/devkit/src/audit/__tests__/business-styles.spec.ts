// 「业务 UI 不写样式」判据的自测：规则与白名单的唯一 home 是 `../business-styles.ts`。
// 与 `sql-escapes.spec.ts` 同口径：造**真的临时包树**（不假 fs）——这条判据最容易放过东西的地方
// 正是「范围」与「怎么算字面量」，两边都各有一条用例。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import {
  isBusinessStyleCheckedPath,
  scanBusinessStyles,
  withoutComments,
  type StyleVarAllowance,
} from "../business-styles.ts";

/**
 * 造一棵临时包树。
 * @param files 相对路径 → 内容。
 * @returns 树的根（绝对路径）。
 */
async function makeTree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "devkit-business-styles-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

/** 违规摘要（文件:行 + 规名）便于断言。 */
function summaryOf(
  violations: readonly { readonly file: string; readonly line: number; readonly rule: string }[],
): string[] {
  return violations.map(
    (violation) => `${violation.file}:${String(violation.line)}:${violation.rule}`,
  );
}

describe("业务 UI 不写样式", () => {
  test("自研 `*.module.css` 与裸 `*.css` 红；`*.css.ts` 不算", async () => {
    const root = await makeTree({
      "packages/agent/dsh-agent/src/ui/a.module.css": ".x { padding: 4px; }",
      "packages/agent/dsh-agent/src/ui/b.css": ".y { color: red; }",
      "packages/agent-ex/session-mode/src/ui/c.css.ts":
        'import { style } from "@vanilla-extract/css";\nexport const x = style({ padding: 0 });',
    });
    const { violations } = await scanBusinessStyles(root);
    expect(summaryOf(violations)).toEqual([
      "packages/agent/dsh-agent/src/ui/a.module.css:1:style-file",
      "packages/agent/dsh-agent/src/ui/b.css:1:style-file",
    ]);
    // 报错要说清「该怎么改」。
    expect(violations[0]?.advice).toContain("Stack");
  });

  test("`.tsx` 的 JSX `style=` 红（含常量引用）；`.ts` 里同名变量不算", async () => {
    const root = await makeTree({
      "packages/agent-ex/session-mode/src/ui/panel.tsx": [
        "const CONST = { padding: 4 };",
        "export function A(): unknown {",
        "  return <div style={{ padding: 4 }} />;",
        "}",
        "export function B(): unknown {",
        "  return <div style={CONST} />;",
        "}",
      ].join("\n"),
      "packages/agent-ex/session-mode/src/ui/plain.ts": [
        "const style = { padding: 4 };",
        "export const x = style.padding;",
      ].join("\n"),
    });
    const { violations } = await scanBusinessStyles(root);
    expect(summaryOf(violations)).toEqual([
      "packages/agent-ex/session-mode/src/ui/panel.tsx:3:inline-style",
      "packages/agent-ex/session-mode/src/ui/panel.tsx:6:inline-style",
    ]);
  });

  test("上游变量：`--dsw-*` 一律红；`--dsh-*` 只白名单；注释与 `.css.ts` 的口径分别处理", async () => {
    const root = await makeTree({
      "packages/agent/dsh-agent/src/ui/a.tsx":
        '// 注释里提 --dsw-alias-label-tertiary 是出处说明，不算引用\nexport const a = "var(--dsw-alias-label-tertiary)";',
      "packages/agent/dsh-agent/src/ui/b.ts": 'export const b = "var(--dsh-chat-content-width)";',
      "packages/agent-ex/session-mode/src/ui/c.css.ts":
        'export const x = { vars: { "--dsh-chat-content-width": "1px" } };',
    });
    // 没有白名单：b.ts 与 c.css.ts 都红。
    expect(summaryOf((await scanBusinessStyles(root)).violations)).toEqual([
      "packages/agent-ex/session-mode/src/ui/c.css.ts:1:upstream-var",
      "packages/agent/dsh-agent/src/ui/a.tsx:2:upstream-var",
      "packages/agent/dsh-agent/src/ui/b.ts:1:upstream-var",
    ]);
    // 白名单登记 b.ts 的运行时契约：只剩 a.tsx 与 c.css.ts（`.css.ts` 一个都不许）。
    const allowVar = new Map<string, StyleVarAllowance>([
      [
        "packages/agent/dsh-agent/src/ui/b.ts",
        { name: "--dsh-chat-content-width", why: "上游按名字读的对话列宽契约" },
      ],
    ]);
    const allowed = await scanBusinessStyles(root, { allowVar });
    expect(summaryOf(allowed.violations)).toEqual([
      "packages/agent-ex/session-mode/src/ui/c.css.ts:1:upstream-var",
      "packages/agent/dsh-agent/src/ui/a.tsx:2:upstream-var",
    ]);
    expect(allowed.staleAllows).toEqual([]);
  });

  test("白名单没跟上就红（文件不在 / 变量不再命中）", async () => {
    const root = await makeTree({
      "packages/agent/dsh-agent/src/ui/b.ts": "export const b = 1;",
    });
    const allowVar = new Map<string, StyleVarAllowance>([
      [
        "packages/agent/dsh-agent/src/ui/b.ts",
        { name: "--dsh-chat-content-width", why: "运行时契约" },
      ],
      ["packages/agent/dsh-agent/src/ui/gone.ts", { name: "--dsh-gone", why: "文件已删" }],
    ]);
    const { violations, staleAllows } = await scanBusinessStyles(root, { allowVar });
    expect(violations).toEqual([]);
    expect(staleAllows.map((entry) => entry.split("  ")[0])).toEqual([
      "packages/agent/dsh-agent/src/ui/b.ts",
      "packages/agent/dsh-agent/src/ui/gone.ts",
    ]);
  });

  test("`.css.ts` 的受管属性走 our vars 或允许字面量；裸颜色 / 裸间距 / 裸字号红", async () => {
    const root = await makeTree({
      "packages/agent/dsh-agent/src/ui/x.css.ts": [
        'import { style } from "@vanilla-extract/css";',
        'import { vars } from "@morlay/zephyr-ui/theme";',
        "export const good = style({",
        '  padding: vars.space["2"],',
        "  margin: 0,",
        '  color: "transparent",',
        '  gap: `${vars.space["1"]} 0`,',
        '  background: "none",',
        '  border: "0.5px solid transparent",',
        '  marginBottom: "0 auto",',
        '  backgroundColor: "currentColor",',
        "});",
        "export const bad = style({",
        "  padding: 6,",
        '  color: "#fff",',
        '  fontSize: "13px",',
        '  paddingBlock: "6px 0",',
        '  borderRadius: "9px",',
        "});",
      ].join("\n"),
    });
    const { violations } = await scanBusinessStyles(root);
    expect(violations.map((violation) => violation.what)).toEqual([
      'padding: "6"',
      'color: "#fff"',
      'fontSize: "13px"',
      'paddingBlock: "6px 0"',
      'borderRadius: "9px"',
    ]);
    expect(violations.every((violation) => violation.rule === "bare-literal")).toBe(true);
    expect(violations[0]?.advice).toContain("vars.color.semantic");
  });

  test("范围只在业务两层的 src（框架层 / 文档 / 产物都不算）", async () => {
    const root = await makeTree({
      "packages/zephyr/zephyr-ui/src/ui/a.module.css": ".x { padding: 4px; }",
      "packages/agent/AGENTS.md": "<div style={{ padding: 4 }} />",
      "packages/agent/dsh-agent/dist/ui/a.js": "<div style={{ padding: 4 }} />",
    });
    const { violations } = await scanBusinessStyles(root);
    expect(violations).toEqual([]);
    expect(isBusinessStyleCheckedPath("packages/agent/dsh-agent/src/ui/x.tsx")).toBe(true);
    expect(isBusinessStyleCheckedPath("packages/agent-ex/session-mode/src/ui/x.css.ts")).toBe(true);
    expect(isBusinessStyleCheckedPath("packages/zephyr/zephyr-ui/src/components/X.css.ts")).toBe(
      false,
    );
    expect(isBusinessStyleCheckedPath("packages/agent/AGENTS.md")).toBe(false);
    expect(isBusinessStyleCheckedPath("packages/agent/dsh-agent/dist/x.js")).toBe(false);
    expect(isBusinessStyleCheckedPath("packages/agent-ex/session-mode/lib/x.ts")).toBe(false);
  });

  test("去注释保留换行（行号与原文一致）、字符串里的 `//` 不当注释", () => {
    const source = [
      "// 一行注释",
      'const url = "https://example.test/x"; // 行尾注释',
      "/* 块注释",
      "   还是注释 */",
      'const keep = "--dsw-alias-label-tertiary";',
    ].join("\n");
    const stripped = withoutComments(source);
    expect(stripped.split("\n")).toHaveLength(source.split("\n").length);
    expect(stripped).toContain("https://example.test/x");
    expect(stripped).not.toContain("一行注释");
    expect(stripped).not.toContain("块注释");
    expect(stripped).toContain("--dsw-alias-label-tertiary");
  });
});
