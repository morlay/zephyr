import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished, vi } from "vitest";
import { bundleClientFactory } from "../cordis-client.ts";

// 上游 React 组件库（`@ui-sdk/react`）的 dist 每个文件首行带 RSC 指令 `"use client"`；
// 浏览器面的产物没有 RSC 语义，打包时剥掉它——否则 rolldown 对每个内联模块报 `[MODULE_LEVEL_DIRECTIVE]`。

const PLUGIN_ID = "@local/devkit-use-client-fixture";

describe("client bundle：第三方模块的 use client 指令", () => {
  test("剥掉指令：产物不含它，也不刷 MODULE_LEVEL_DIRECTIVE 告警", async () => {
    const directory = await realpath(await mkdtemp(join(tmpdir(), "devkit-use-client-")));
    onTestFinished(() => rm(directory, { recursive: true, force: true }));
    await writeFile(
      join(directory, "entry.ts"),
      '"use client";\nexport { hello } from "./client.ts";\n',
    );
    await writeFile(
      join(directory, "client.ts"),
      '"use client";\nexport function hello(): string { return "hi"; }\n',
    );
    const warned: string[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warned.push(args.map((arg) => String(arg)).join(" "));
    });
    onTestFinished(() => warn.mockRestore());
    const code = await bundleClientFactory({ name: PLUGIN_ID, entry: join(directory, "entry.ts") });
    expect(warned.filter((line) => line.includes("MODULE_LEVEL_DIRECTIVE"))).toEqual([]);
    expect(code).not.toContain('"use client"');
    expect(code).toContain("hello");
  });
});
