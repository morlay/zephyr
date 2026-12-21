// 「zephyr-app 上游包白名单」判据的自测：规则与白名单表的唯一 home 是 `../rules.ts`（表）与
// `../zephyr-app-upstreams.ts`（扫描）。
//
// 与 `sql-escapes.spec.ts` 同口径：造**真的临时包树**（不假 fs），因为这条判据最容易放过东西的地方
// 正是「范围」与「什么算出现」——哪一层算、产物跳不跳、生成物豁不豁免、注释算不算。
//
// 末一条扫**真仓库**：白名单与代码会各自漂，这一条是它们的对照。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { GENERATED_ARTIFACT_HEADER, ZEPHYR_APP_UPSTREAM_WHITELIST } from "../rules.ts";
import { isZephyrAppUpstreamCheckedPath, scanZephyrAppUpstreams } from "../zephyr-app-upstreams.ts";

/** 仓库根：本文件在 `devpackages/devkit/src/audit/__tests__/` 下。 */
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");

/** 判据范围内的源码路径前缀（夹具里反复用）。 */
const SRC = "packages/zephyr/zephyr-app/src";

/**
 * 造一棵临时包树。
 * @param files 相对路径 → 内容。
 * @returns 树的根（绝对路径）。
 */
async function makeTree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "devkit-zephyr-app-upstreams-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

describe("zephyr-app 上游包白名单", () => {
  test("表外的包即红：import、再导出、`import()` 与字符串引用都算，子路径归到包名上", async () => {
    const root = await makeTree({
      [SRC + "/domain-leak.ts"]: [
        'import { LlmRuntime } from "@deepseek-ai/dsh-llm";',
        'export type Row = import("@deepseek-ai/dsh-llm/types").Row;',
        'export const key = "remote.mux";',
        'export const load = () => import("@deepseek-ai/dsh-api-session-controller/remote");',
        "export type T = LlmRuntime;",
      ].join("\n"),
    });
    const { violations, references } = await scanZephyrAppUpstreams(root);
    expect(violations.map((v) => v.name + "@" + String(v.line))).toEqual([
      "@deepseek-ai/dsh-llm@1",
      "@deepseek-ai/dsh-llm@2",
      "@deepseek-ai/dsh-api-session-controller@4",
    ]);
    // 表内的引用仍留在 `references` 里：将来问「这个包到底谁在用」，答案还在。
    expect(references).toHaveLength(3);
    // 报错要说清「该怎么改」，不然读者只知道红、不知道往哪走。
    expect(violations[0]?.advice).toContain("ZEPHYR_APP_UPSTREAM_WHITELIST");
    expect(violations[0]?.kind).toBe("import");
  });

  test("字符串里点名的上游包同样算（按名字点行的写法在 AST 里没有 import）", async () => {
    const root = await makeTree({
      [SRC + "/rows.ts"]: "export const rows = ['@deepseek-ai/dsh-llm/remote'];",
    });
    const { violations } = await scanZephyrAppUpstreams(root);
    expect(violations.map((v) => v.name + ":" + v.kind)).toEqual(["@deepseek-ai/dsh-llm:string"]);
  });

  test("表内的包不红（含子路径与 `import type`）", async () => {
    const root = await makeTree({
      [SRC + "/host.ts"]: [
        'import type { Context } from "@deepseek-ai/cordis";',
        'import { Schema } from "@deepseek-ai/schemastery";',
        'export { x } from "@deepseek-ai/dsh-api-gateway";',
        "export const slot = '@deepseek-ai/dsh-client-ui-slots/src/registry.ts';",
        "export type C = Context;",
        "export const s = Schema;",
      ].join("\n"),
    });
    const { violations, files } = await scanZephyrAppUpstreams(root);
    expect(violations).toEqual([]);
    expect(files).toBe(1);
  });

  test("生成物按既有口径豁免：首行 `@generated` 的表外引用不红，手写物照判", async () => {
    const root = await makeTree({
      [SRC + "/contract/projected.contract.ts"]: [
        GENERATED_ARTIFACT_HEADER,
        'import { LlmRuntime } from "@deepseek-ai/dsh-llm";',
        "export type T = LlmRuntime;",
      ].join("\n"),
      [SRC + "/handwritten.ts"]: 'export type U = import("@deepseek-ai/dsh-llm").U;',
    });
    const { violations, generated } = await scanZephyrAppUpstreams(root);
    expect(generated).toBe(1);
    expect(violations.map((v) => v.file)).toEqual([SRC + "/handwritten.ts"]);
  });

  test("范围只认 `zephyr-app/src` 的源码：别的包、产物目录、非源码后缀与注释都不判", async () => {
    const root = await makeTree({
      "packages/zephyr/zephyr-dev/src/vite.ts": 'export type T = import("@deepseek-ai/dsh-llm").T;',
      [SRC + "/dist/built.ts"]: 'export type T = import("@deepseek-ai/dsh-llm").T;',
      [SRC + "/ui/base.css"]: "/* 上游 `@deepseek-ai/dsh-llm` 的样式 */",
      [SRC + "/commented.ts"]: [
        "// 上游 `@deepseek-ai/dsh-llm` 的说明：注释不是依赖",
        "/* @deepseek-ai/dsh-api-session-controller */",
        "export const ok = 1;",
      ].join("\n"),
    });
    const { violations, files } = await scanZephyrAppUpstreams(root);
    expect(violations).toEqual([]);
    expect(files).toBe(1);
    expect(isZephyrAppUpstreamCheckedPath("packages/zephyr/zephyr-app/src/index.ts")).toBe(true);
    expect(
      isZephyrAppUpstreamCheckedPath("packages/zephyr/zephyr-app/src/__tests__/x.spec.ts"),
    ).toBe(true);
    expect(isZephyrAppUpstreamCheckedPath("packages/zephyr/zephyr-app/src/testing/x.ts")).toBe(
      true,
    );
    expect(isZephyrAppUpstreamCheckedPath("packages/zephyr/zephyr-app/src/ui/base.css")).toBe(
      false,
    );
    expect(isZephyrAppUpstreamCheckedPath("packages/zephyr/zephyr-app/dist/x.js")).toBe(false);
  });

  test("白名单表：规格那 20 条一条不缺，UI 原语只有三条（删条目不是变绿的路）", () => {
    const expected = [
      // 基础设施（17）
      "@deepseek-ai/cordis",
      "@deepseek-ai/schemastery",
      "@deepseek-ai/dsh-api-gateway",
      "@deepseek-ai/dsh-api-remotes",
      "@deepseek-ai/dsh-api-remote-access",
      "@deepseek-ai/dsh-client-connection",
      "@deepseek-ai/dsh-client-resources",
      "@deepseek-ai/dsh-client-store",
      "@deepseek-ai/dsh-client-web",
      "@deepseek-ai/dsh-credentials",
      "@deepseek-ai/dsh-home-paths",
      "@deepseek-ai/dsh-host-webserver",
      "@deepseek-ai/dsh-scope",
      "@deepseek-ai/dsh-settings",
      "@deepseek-ai/dsh-typert-protocol",
      "@deepseek-ai/dsh-typert-registry",
      "@deepseek-ai/dsh-util-crypto",
      // UI 原语（3）
      "@deepseek-ai/dsh-client-ui-slots",
      "@deepseek-ai/dsh-client-ui-theme",
      "@deepseek-ai/dsh-client-ui-settings",
    ];
    const names = [...ZEPHYR_APP_UPSTREAM_WHITELIST.keys()];
    expect(expected.filter((name) => !names.includes(name))).toEqual([]);
    // 表里的每一条都得说清自己是哪一类（表外即业务泄漏，表内也要有理由）。
    expect(
      names.filter((name) => !(ZEPHYR_APP_UPSTREAM_WHITELIST.get(name) ?? "").includes("：")),
    ).toEqual([]);
    expect(
      names.filter((name) => (ZEPHYR_APP_UPSTREAM_WHITELIST.get(name) ?? "").startsWith("UI 原语")),
    ).toEqual([
      "@deepseek-ai/dsh-client-ui-slots",
      "@deepseek-ai/dsh-client-ui-theme",
      "@deepseek-ai/dsh-client-ui-settings",
    ]);
  });

  test("真仓库现在绿：`packages/zephyr/zephyr-app/src/**` 的表外引用 0 处", async () => {
    const { files, violations } = await scanZephyrAppUpstreams(REPO_ROOT);
    expect(files, "一份源码都没扫到 = 判据没跑起来").toBeGreaterThan(0);
    expect(
      violations.map((v) => v.file + ":" + String(v.line) + "  " + v.name),
      "表外的上游包即业务泄漏（搬回它所属的域）",
    ).toEqual([]);
  });
});
