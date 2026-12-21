// 「client 半」逐包判据的自测：规则的家是 `../client-half.ts`，名单的家是 `../../build/client-modules.ts`。
//
// 与 `sql-escapes.spec.ts` 同口径：造**真的临时包目录**（不假 fs），因为「成对」那条判的就是
// 「清单说在、文件不在」这种跨文件的半成品状态。
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { jsonRecordOf } from "../../shape.ts";
import { INJECTED_RUNTIME_DECLARABLE, clientHalfProblemsOf } from "../client-half.ts";

/** 仓库根：本文件在 `devpackages/devkit/src/audit/__tests__/` 下。 */
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");

/**
 * 造一个临时包目录。
 * @param files - 相对路径 → 内容。
 * @returns 包目录（绝对路径）。
 */
async function makePackage(files: Record<string, string>): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), "devkit-client-half-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(cwd, path, ".."), { recursive: true });
    await writeFile(join(cwd, path), content);
  }
  return cwd;
}

/** 一份清单文本。 */
function manifestText(value: Record<string, unknown>): string {
  return JSON.stringify(value, null, 2);
}

/**
 * 判一个临时包的清单与文件。
 * @param files - 相对路径 → 内容。
 * @returns 违规文案。
 */
async function problemsOf(files: Record<string, string>): Promise<string[]> {
  const cwd = await makePackage(files);
  const manifest = jsonRecordOf(await readFile(join(cwd, "package.json"), "utf8"), "package.json");
  return clientHalfProblemsOf({
    cwd,
    manifest,
    name: typeof manifest["name"] === "string" ? manifest["name"] : undefined,
  });
}

describe("client 半的三条判据", () => {
  test("`dsh.client` 与 `src/dsh-bundle.client.ts` 成对：两边都缺一半都红", async () => {
    const onlyManifest = await problemsOf({
      "package.json": manifestText({ name: "@fixture/x", dsh: { client: { platform: "web" } } }),
    });
    expect(onlyManifest.join("\n")).toContain("src/dsh-bundle.client.ts");

    const onlyFile = await problemsOf({
      "package.json": manifestText({ name: "@fixture/x" }),
      "src/dsh-bundle.client.ts": "export const name = 'x';\n",
    });
    expect(onlyFile.join("\n")).toContain("dsh.client");

    // 成对：`.tsx` 也算固定文件，清单写了就绿。
    expect(
      await problemsOf({
        "package.json": manifestText({ name: "@fixture/x", dsh: { client: { platform: "web" } } }),
        "src/dsh-bundle.client.tsx": "export const name = 'x';\n",
      }),
    ).toEqual([]);
  });

  test("不声明转译器注入的运行时；唯一的例外是 TS 运行时入口自己", async () => {
    const declared = await problemsOf({
      "package.json": manifestText({
        name: "@fixture/x",
        dependencies: { ["@oxc-project/runtime"]: "catalog:" },
      }),
    });
    expect(declared.map((problem) => problem.includes("@oxc-project/runtime"))).toEqual([true]);

    // 四份依赖区段都判：`devDependencies` 里声明同样是声明。
    const dev = await problemsOf({
      "package.json": manifestText({
        name: "@fixture/x",
        devDependencies: { ["@oxc-project/runtime"]: "catalog:" },
      }),
    });
    expect(dev).toHaveLength(1);

    for (const name of INJECTED_RUNTIME_DECLARABLE) {
      expect(
        await problemsOf({
          "package.json": manifestText({
            name,
            dependencies: { ["@oxc-project/runtime"]: "catalog:" },
          }),
        }),
      ).toEqual([]);
    }
  });

  test("external 只信显式声明：通配、baseline 已有的、会被内联的契约层包都红", async () => {
    const withClient = (external: unknown) => ({
      "package.json": manifestText({
        name: "@fixture/x",
        dsh: { client: { platform: "web", external } },
      }),
      "src/dsh-bundle.client.ts": "export const name = 'x';\n",
    });
    const wildcard = await problemsOf(withClient(["@deepseek-ai/*"]));
    expect(wildcard.join("\n")).toContain("不是精确 specifier");

    const baseline = await problemsOf(withClient(["@deepseek-ai/dsh-client-ui-slots"]));
    expect(baseline.join("\n")).toContain("baseline");

    const layer = await problemsOf(withClient(["@deepseek-ai/dsh-session"]));
    expect(layer.join("\n")).toContain("契约层");

    const notArray = await problemsOf(withClient("@deepseek-ai/dsh-client-ui-layout"));
    expect(notArray.join("\n")).toContain("必须是字符串数组");

    // 点名一条 baseline 之外、不被内联的上游行：绿（那正是这个口子的正常用法）。
    expect(await problemsOf(withClient(["@deepseek-ai/dsh-client-ui-layout"]))).toEqual([]);
  });

  test("真仓库的两个 bundle 包现在都绿", async () => {
    for (const dir of [
      "packages/dsh-bundle/better-session",
      "packages/dsh-bundle/dsh-session-mode-profile",
    ]) {
      const cwd = join(REPO_ROOT, ...dir.split("/"));
      const manifest = jsonRecordOf(
        await readFile(join(cwd, "package.json"), "utf8"),
        "package.json",
      );
      expect(
        await clientHalfProblemsOf({
          cwd,
          manifest,
          name: typeof manifest["name"] === "string" ? manifest["name"] : undefined,
        }),
        dir,
      ).toEqual([]);
    }
  });
});
