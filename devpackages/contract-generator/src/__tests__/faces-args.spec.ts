// 判据：`--face` 的多值解析（重复 / 逗号 / 去重 / 未知面报错）与 CLI 参数解析。
import { describe, expect, test } from "vitest";
import { DEFAULT_CONVERT_OUT, parseCliArgs } from "../args.ts";
import { faceEnabled, FACES, parseFaces } from "../faces.ts";

describe("面清单", () => {
  test("清单覆盖契约两侧、端点、位置与字典", () => {
    expect([...FACES]).toEqual([
      "contract",
      "contract-client",
      "endpoint",
      "slot-definitions",
      "locale-definitions",
    ]);
  });

  test("--face 支持重复与逗号分隔，结果去重且保序", () => {
    expect(parseFaces(["contract,endpoint", "slot-definitions", "endpoint"])).toEqual([
      "contract",
      "endpoint",
      "slot-definitions",
    ]);
    expect(parseFaces([" contract , , endpoint "])).toEqual(["contract", "endpoint"]);
    expect(parseFaces([])).toEqual([]);
  });

  test("未知的面直接报错并列出可用面", () => {
    expect(() => parseFaces(["contract", "bogus"])).toThrow(/未知的面 "bogus".*contract/u);
  });

  test("没给 --face 时全部面都产，给了就只产列出的", () => {
    expect(faceEnabled(undefined, "contract")).toBe(true);
    expect(faceEnabled([], "endpoint")).toBe(true);
    expect(faceEnabled(["contract"], "contract")).toBe(true);
    expect(faceEnabled(["contract"], "endpoint")).toBe(false);
  });
});

describe("CLI 参数", () => {
  test("位置参数与缺省值", () => {
    const args = parseCliArgs(["vendor/deepseek-harness"]);
    expect(args.upstreamRoot).toBe("vendor/deepseek-harness");
    expect(args.packages).toEqual([]);
    expect(args.owners).toEqual([]);
    expect(args.converts).toEqual([]);
    expect(args.outDir).toBe(DEFAULT_CONVERT_OUT);
    expect(args.faces).toEqual([]);
    expect(args.write).toBe(false);
  });

  test("上游包筛选与 --owner 分开收", () => {
    const args = parseCliArgs([
      "vendor/deepseek-harness",
      "--owner",
      "@morlay/zephyr-ui",
      "@deepseek-ai/dsh-agent",
      "--write",
    ]);
    expect(args.owners).toEqual(["@morlay/zephyr-ui"]);
    expect(args.packages).toEqual(["@deepseek-ai/dsh-agent"]);
    expect(args.write).toBe(true);
  });

  test("--face 可以出现多次，--convert / --out 各自收", () => {
    const args = parseCliArgs([
      "vendor/deepseek-harness",
      "--face",
      "contract,contract-client",
      "--face",
      "slot-definitions",
      "--convert",
      "@deepseek-ai/dsh-client-ui-file-drag",
      "--out",
      "packages/zephyr/zephyr-ui/src/ui/converted",
      "--write",
    ]);
    expect(args.faces).toEqual(["contract", "contract-client", "slot-definitions"]);
    expect(args.converts).toEqual(["@deepseek-ai/dsh-client-ui-file-drag"]);
    expect(args.outDir).toBe("packages/zephyr/zephyr-ui/src/ui/converted");
  });

  test("缺 upstreamRoot 时它是 undefined（由 cli 打用法）", () => {
    expect(parseCliArgs(["--write"]).upstreamRoot).toBeUndefined();
  });

  test("未知选项与缺参数的选项直接报错", () => {
    expect(() => parseCliArgs(["vendor", "--bogus"])).toThrow(/未知选项 --bogus/u);
    expect(() => parseCliArgs(["vendor", "--face"])).toThrow(/--face 缺参数/u);
    expect(() => parseCliArgs(["vendor", "--owner"])).toThrow(/--owner 缺参数/u);
  });
});
