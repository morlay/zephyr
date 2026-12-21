// 清单覆盖判据（设计《npm 发布线》的「验收与验证」2）：`publishConfig.exports` 覆盖顶层 `exports` 每个键、目标文件真的在。
// 两个调用方（`just publish-npm` 的守门与 `just verify-release` 的判据 2）共用这一份实现；
// 清单面从 `workspace/manifest.ts` 读（审计的缺键判据与这里同源）。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { manifestFacadeOf } from "../../workspace/manifest.ts";
import { coverageProblems, targetFiles } from "../manifest-coverage.ts";

async function makePackage(raw: Record<string, unknown>, files: readonly string[] = []) {
  const directory = await mkdtemp(join(tmpdir(), "devkit-coverage-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, "package.json"), JSON.stringify(raw, null, 2) + "\n");
  for (const file of files) {
    await mkdir(join(directory, file, ".."), { recursive: true });
    await writeFile(join(directory, file), "\n");
  }
  return directory;
}

describe("targetFiles", () => {
  test("字符串目标是它自己，对象目标取 types 与 default", () => {
    expect(targetFiles("./src/styles.css")).toEqual(["./src/styles.css"]);
    expect(targetFiles({ types: "./dist/index.d.mts", default: "./dist/index.mjs" })).toEqual([
      "./dist/index.d.mts",
      "./dist/index.mjs",
    ]);
    expect(targetFiles(undefined)).toEqual([]);
  });
});

describe("coverageProblems", () => {
  test("发布态覆盖每个键且目标都在时没有问题", async () => {
    const raw = {
      name: "@local/fixture",
      exports: { ".": "./src/index.ts", "./brand-font.css": "./src/styles/brand-font.css" },
      publishConfig: {
        exports: {
          ".": { types: "./dist/index.d.mts", default: "./dist/index.mjs" },
          "./brand-font.css": "./src/styles/brand-font.css",
        },
      },
    };
    const directory = await makePackage(raw, [
      "dist/index.mjs",
      "dist/index.d.mts",
      "src/styles/brand-font.css",
    ]);
    expect(await coverageProblems({ dir: directory, manifest: manifestFacadeOf(raw) })).toEqual([]);
  });

  test("发布态少一个键就报缺键", async () => {
    const raw = {
      name: "@local/fixture",
      exports: { ".": "./src/index.ts", "./server": "./src/server/index.ts" },
      publishConfig: { exports: { ".": "./dist/index.mjs" } },
    };
    const directory = await makePackage(raw, ["dist/index.mjs"]);
    expect(await coverageProblems({ dir: directory, manifest: manifestFacadeOf(raw) })).toEqual([
      "@local/fixture: publishConfig.exports 缺键 ./server",
    ]);
  });

  test("目标文件不在就报不存在", async () => {
    const raw = {
      name: "@local/fixture",
      exports: { ".": "./src/index.ts" },
      publishConfig: {
        exports: { ".": { types: "./dist/index.d.mts", default: "./dist/index.mjs" } },
      },
    };
    const directory = await makePackage(raw, ["dist/index.mjs"]);
    expect(await coverageProblems({ dir: directory, manifest: manifestFacadeOf(raw) })).toEqual([
      "@local/fixture: . → ./dist/index.d.mts 不存在",
    ]);
  });
});

// 插件的资源出口（`./locale/*.json`）列的是一个模式，不是一个文件：判「至少一个实际文件匹配」。
describe("带 * 的资源出口", () => {
  const raw = {
    name: "@local/fixture",
    exports: {},
    publishConfig: { exports: { "./locale/*.json": "./locale/*.json" } },
  };

  test("有文件匹配就通过（多个语言文件都在同一个模式里）", async () => {
    const directory = await makePackage(raw, ["locale/en.json", "locale/zh.json"]);
    expect(await coverageProblems({ dir: directory, manifest: manifestFacadeOf(raw) })).toEqual([]);
  });

  test("目录在但没有匹配的文件就报没有文件匹配（空 locale 目录不算导出了东西）", async () => {
    const directory = await makePackage(raw, ["locale/README.md"]);
    expect(await coverageProblems({ dir: directory, manifest: manifestFacadeOf(raw) })).toEqual([
      "@local/fixture: ./locale/*.json → ./locale/*.json 没有文件匹配",
    ]);
  });

  test("目录整个不在也报没有文件匹配", async () => {
    const directory = await makePackage(raw);
    expect(await coverageProblems({ dir: directory, manifest: manifestFacadeOf(raw) })).toEqual([
      "@local/fixture: ./locale/*.json → ./locale/*.json 没有文件匹配",
    ]);
  });
});
