// 判据「发布包 engines.dsh 与 mise.toml 的 DEEPSEEK_HARNESS_VERSION 同源」的自测。
//
// 咬的错误：`engines.dsh` 由 `devkit build` 按环境变量推导写回，没有判据盯它同源——`mise.toml` 升了版本
// 而构建没写回，清单里就留着旧范围，上游装配按旧范围放行/拦截都不会有人发现。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { enginesDshProblemsOf, harnessVersionOf } from "../package-audit.ts";

const MISE = [
  "[env]",
  'DEEPSEEK_HARNESS_DIR = "vendor/deepseek-harness"',
  'DEEPSEEK_HARNESS_VERSION = "0.3.0-rc.3"',
  "",
].join("\n");

describe("harnessVersionOf", () => {
  test("取 mise.toml 的 DEEPSEEK_HARNESS_VERSION", () => {
    expect(harnessVersionOf(MISE)).toBe("0.3.0-rc.3");
  });

  test("没有那一行就是 undefined（判不了）", () => {
    expect(harnessVersionOf('[env]\nFOO = "1"\n')).toBeUndefined();
  });
});

describe("engines.dsh 与 mise.toml 同源", () => {
  const base = {
    name: "@morlay/dsh-agent",
    releaseMember: true,
    enginesDsh: ">= 0.3.0-rc.3 < 0.3.1",
    harnessVersion: "0.3.0-rc.3",
  };

  test("下界 = mise.toml 版本、上界下一 patch 线的发布包是绿", () => {
    expect(enginesDshProblemsOf(base)).toEqual([]);
  });

  test("旧范围（构建没写回）是红", () => {
    const problems = enginesDshProblemsOf({ ...base, enginesDsh: ">= 0.2.0 < 0.2.1" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(">= 0.2.0 < 0.2.1");
    expect(problems[0]).toContain(">= 0.3.0-rc.3 < 0.3.1");
  });

  test("上界不是下一 patch 线（例如写成下下个）也是红", () => {
    expect(enginesDshProblemsOf({ ...base, enginesDsh: ">= 0.3.0-rc.3 < 0.3.2" })).toHaveLength(1);
  });

  test("发布包缺 engines.dsh 是红", () => {
    const problems = enginesDshProblemsOf({ ...base, enginesDsh: undefined });
    expect(problems).toEqual(["缺 engines.dsh（期望 `>= 0.3.0-rc.3 < 0.3.1`）"]);
  });

  test("private 包不判（不进 registry，engines.dsh 对它没意义）", () => {
    expect(
      enginesDshProblemsOf({
        ...base,
        name: "@local/devkit",
        releaseMember: false,
        enginesDsh: undefined,
      }),
    ).toEqual([]);
  });

  test("@morlay/dsh-oxc-node 走独立版本线，是例外", () => {
    expect(
      enginesDshProblemsOf({ ...base, name: "@morlay/dsh-oxc-node", enginesDsh: undefined }),
    ).toEqual([]);
  });

  test("mise.toml 不在（夹具世界没有仓库根）：判不了，不报", () => {
    expect(
      enginesDshProblemsOf({ ...base, harnessVersion: undefined, enginesDsh: ">= 0.0.0 < 0.0.1" }),
    ).toEqual([]);
  });
});
