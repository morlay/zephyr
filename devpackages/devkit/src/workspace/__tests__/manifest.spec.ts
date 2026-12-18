// 清单面（`package.json`）只有一个模块解释：发布集合成员、开发态与发布态出口表、`private` 分档。
// 这里钉两件事：读取的语义；审计（`missingPublishedExports`）与验收/发布守门（`coverageProblems`）对同一份清单同源。
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { writePackageManifest } from "../../build/package-exports.ts";
import { coverageProblems } from "../../release/manifest-coverage.ts";
import { jsonRecordOf } from "../../shape.ts";
import { manifestFacadeOf, missingPublishedExports } from "../manifest.ts";

async function makeDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "devkit-manifest-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

describe("manifestFacadeOf：清单面只由这里解释", () => {
  test("发布包：分档与两套出口表", () => {
    const facade = manifestFacadeOf({
      name: "@local/fixture",
      version: "0.2.0",
      exports: { ".": "./src/index.ts", "./server": "./src/server/index.ts" },
      publishConfig: {
        exports: { ".": { types: "./dist/index.d.mts", default: "./dist/index.mjs" } },
      },
    });
    expect(facade.name).toBe("@local/fixture");
    expect(facade.version).toBe("0.2.0");
    expect(facade.isPrivate).toBe(false);
    expect(facade.releaseMember).toBe(true);
    expect(Object.keys(facade.devExports ?? {})).toEqual([".", "./server"]);
    expect(Object.keys(facade.publishedExports ?? {})).toEqual(["."]);
    expect(facade.hasPublishConfig).toBe(true);
  });

  test("private 包：不进发布集合、不判发布态覆盖", () => {
    const facade = manifestFacadeOf({
      name: "@local/fixture",
      private: true,
      exports: { ".": "./src/index.ts" },
    });
    expect(facade.isPrivate).toBe(true);
    expect(facade.releaseMember).toBe(false);
    expect(facade.hasPublishConfig).toBe(false);
    expect(missingPublishedExports(facade)).toEqual([]);
  });

  test("发布态字段按需读取：engines.dsh / dsh / files / 依赖表", () => {
    const facade = manifestFacadeOf({
      name: "@local/fixture",
      engines: { node: ">=22", dsh: ">= 1.0.0 < 1.0.1" },
      dsh: { bundle: { patch: "./dist/cordis.patch.yml" }, client: { platform: "web" } },
      files: ["dist"],
      dependencies: { a: "^1.0.0" },
      peerDependencies: { b: "^2.0.0" },
      optionalDependencies: { c: "^3.0.0" },
    });
    expect(facade.enginesDsh).toBe(">= 1.0.0 < 1.0.1");
    expect(facade.dsh?.bundle?.patch).toBe("./dist/cordis.patch.yml");
    expect(facade.dsh?.client?.platform).toBe("web");
    expect(facade.files).toEqual(["dist"]);
    expect(Object.keys(facade.dependencies)).toEqual(["a"]);
    expect(Object.keys(facade.peerDependencies)).toEqual(["b"]);
    expect(Object.keys(facade.optionalDependencies)).toEqual(["c"]);
  });

  test("出口值不是字符串或表就跳过", () => {
    const facade = manifestFacadeOf({
      name: "@local/fixture",
      exports: { ".": "./src/index.ts", "./bad": 42, "./list": ["x"] },
    });
    expect(Object.keys(facade.devExports ?? {})).toEqual(["."]);
  });
});

describe("publishConfig.exports 覆盖判据只有一处实现：审计与验收同源", () => {
  test("漏一个键：两处报同一组缺键", async () => {
    const dir = await makeDir();
    await mkdir(join(dir, "dist"), { recursive: true });
    await writeFile(join(dir, "dist/index.mjs"), "\n");
    const facade = manifestFacadeOf({
      name: "@local/fixture",
      exports: { ".": "./src/index.ts", "./server": "./src/server/index.ts" },
      publishConfig: { exports: { ".": "./dist/index.mjs" } },
    });
    expect(missingPublishedExports(facade)).toEqual(["./server"]);
    expect(await coverageProblems({ dir, manifest: facade })).toEqual([
      "@local/fixture: publishConfig.exports 缺键 ./server",
    ]);
  });

  test("发布包缺整套 publishConfig.exports：两处都报顶层 exports 的全部键", async () => {
    const dir = await makeDir();
    const facade = manifestFacadeOf({
      name: "@local/fixture",
      exports: { ".": "./src/index.ts" },
    });
    expect(missingPublishedExports(facade)).toEqual(["."]);
    expect(await coverageProblems({ dir, manifest: facade })).toEqual([
      "@local/fixture: publishConfig.exports 缺键 .",
    ]);
  });

  test("private 包缺 publishConfig.exports 不报（两处都不判发布态覆盖）", async () => {
    const dir = await makeDir();
    const facade = manifestFacadeOf({
      name: "@local/fixture",
      private: true,
      exports: { ".": "./src/index.ts" },
    });
    expect(missingPublishedExports(facade)).toEqual([]);
    expect(await coverageProblems({ dir, manifest: facade })).toEqual([]);
  });
});

describe("构建写回的分档与清单面同源", () => {
  test("private 包写回后仍按 private 分档、不带 publishConfig", async () => {
    const dir = await makeDir();
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name: "@local/fixture", private: true, type: "module" }, null, 2) + "\n",
    );
    await writePackageManifest(dir, { entries: {} });
    const facade = manifestFacadeOf(
      jsonRecordOf(await readFile(join(dir, "package.json"), "utf8"), "package.json"),
    );
    expect(facade.isPrivate).toBe(true);
    expect(facade.releaseMember).toBe(false);
    expect(facade.hasPublishConfig).toBe(false);
  });
});
