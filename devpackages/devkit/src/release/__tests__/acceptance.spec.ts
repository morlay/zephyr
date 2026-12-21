// 判据 7（private 分档）的自测：非打包的 `private` 包不带 `publishConfig` / `engines.dsh`。
//
// 咬的错误：判据 7 的包集合原本只取 `packages/*/*`（其中没有 `private` 包）——`private: true` 都在
// `devpackages/*`，所以「private 带 publishConfig」这条从来没有真的被扫到过、恒过。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { manifestFacadeOf } from "../../workspace/manifest.ts";
import { TOOLCHAIN_PACKAGES_FILTER } from "../../workspace/packages.ts";
import { privateManifestProblems } from "../acceptance.ts";

type CriterionPkg = Parameters<typeof privateManifestProblems>[0][number];

/**
 * 造一个判据 7 的输入包（清单面从真清单解析，不手捏 facade）。
 * @param raw - `package.json` 的字段。
 * @param dir - 包目录。
 * @returns 判据 7 的输入。
 */
function pkgOf(raw: Record<string, unknown>): CriterionPkg {
  return { manifest: manifestFacadeOf(raw) };
}

describe("判据 7：private 包不带 publishConfig / engines.dsh", () => {
  test("private 包带 publishConfig 该红（反例）", () => {
    const problems = privateManifestProblems([
      pkgOf({
        name: "@local/devkit",
        version: "0.0.0",
        private: true,
        publishConfig: { access: "public" },
      }),
    ]);
    expect(problems).toEqual(["@local/devkit: private 却带 publishConfig"]);
  });

  test("private 包带 engines.dsh 该红；两样都带就都点名", () => {
    expect(
      privateManifestProblems([
        pkgOf({
          name: "@local/dts-prepare",
          version: "0.0.0",
          private: true,
          engines: { dsh: ">= 0.3.0-rc.3 < 0.3.1" },
        }),
      ]),
    ).toEqual(["@local/dts-prepare: private 却带 engines.dsh"]);
    expect(
      privateManifestProblems([
        pkgOf({
          name: "@local/devkit",
          version: "0.0.0",
          private: true,
          publishConfig: {},
          engines: { dsh: ">= 0.3.0 < 0.3.1" },
        }),
      ]),
    ).toEqual(["@local/devkit: private 却带 publishConfig / engines.dsh"]);
  });

  test("干净的 private 包与发布包都不报", () => {
    expect(
      privateManifestProblems([
        pkgOf({ name: "@local/devkit", version: "0.0.0", private: true }),
        pkgOf({
          name: "@morlay/dsh-agent",
          version: "0.0.0",
          publishConfig: { exports: { ".": "./dist/index.mjs" } },
          engines: { dsh: ">= 0.3.0-rc.3 < 0.3.1" },
        }),
      ]),
    ).toEqual([]);
  });

  test("判据 7 扫两层：发布集合之外还含 devpackages/*", () => {
    expect(TOOLCHAIN_PACKAGES_FILTER).toBe("./devpackages/*");
  });
});
