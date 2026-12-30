// 端点认领差集的**需求范围**（`summarize.ts`）：按应用的依赖闭包收敛——闭包内的客户端缺宿主行照样红，
// 闭包外（这个应用不装的包）的远程组不算它的缺口（最小应用 `apps/ui-gallery` 就是这一档）。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { packageReportFrom, summarizeAudit, type PackageReport } from "../summarize.ts";

/** 收 stdout / stderr 行（汇总器的输出口可注入）。 */
function capture() {
  const lines: string[] = [];
  const errors: string[] = [];
  return {
    lines,
    errors,
    output: {
      log: (line: string) => lines.push(line),
      error: (line: string) => errors.push(line),
    },
  };
}

/**
 * 造一个最小夹具世界：两个包（`@morlay/biz` 带 `settings` 组的需求与宿主行；`@morlay/other` 只有一份
 * 清单）+ 一个应用（清单只点名 `provideOther()`，不装 `provideSetting()`）。
 * @param appDependencies - 应用 `package.json` 的 `dependencies`。
 * @param providers - 应用宿主清单 `zephyr.provide.ts` 的源码（缺省只装 `provideOther()`）。
 * @returns 仓库根与两份包报告。
 */
async function fixtureWorld(
  appDependencies: Record<string, string>,
  providers = "export function demoProviders() { return [...provideOther()]; }",
): Promise<{
  root: string;
  reports: readonly PackageReport[];
}> {
  const root = await mkdtemp(join(tmpdir(), "devkit-claim-scope-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const bizDir = join(root, "packages", "agent", "biz");
  await mkdir(join(bizDir, "src"), { recursive: true });
  await writeFile(
    join(bizDir, "package.json"),
    JSON.stringify({ name: "@morlay/biz", private: true, dependencies: {} }, null, 2) + "\n",
  );
  const otherDir = join(root, "packages", "agent", "other");
  await mkdir(join(otherDir, "src"), { recursive: true });
  await writeFile(
    join(otherDir, "package.json"),
    JSON.stringify({ name: "@morlay/other", private: true, dependencies: {} }, null, 2) + "\n",
  );
  const appDir = join(root, "apps", "demo");
  await mkdir(join(appDir, "src"), { recursive: true });
  await writeFile(
    join(appDir, "package.json"),
    JSON.stringify({ name: "demo", private: true, dependencies: appDependencies }, null, 2) + "\n",
  );
  await writeFile(join(appDir, "src", "zephyr.provide.ts"), providers + "\n");
  const reports = [
    packageReportFrom({
      pkg: "@morlay/biz",
      dir: bizDir,
      group: "agent",
      remoteDemands: [
        { group: "settings", file: "src/endpoint/settings.endpoint.ts#SettingsEndpoint" },
      ],
      remoteClaims: [
        {
          kind: "handler",
          group: "settings",
          row: "class:SettingEndpointDefault",
          file: "src/server/settings.endpoint.ts",
        },
      ],
      remoteLists: [{ provide: "provideSetting", rows: ["class:SettingEndpointDefault"] }],
      remoteClasses: [
        { name: "SettingEndpointDefault", group: "", base: "SettingsEndpoint", own: true },
      ],
    }),
    packageReportFrom({
      pkg: "@morlay/other",
      dir: otherDir,
      group: "agent",
      remoteLists: [{ provide: "provideOther", rows: [] }],
    }),
  ];
  return { root, reports };
}

describe("端点认领差集的需求范围按应用依赖闭包收敛", () => {
  test("反证：应用依赖的包有需求、宿主清单缺那一行 → 仍然红", async () => {
    const { root, reports } = await fixtureWorld({ "@morlay/biz": "workspace:^" });
    const { lines, output } = capture();
    const code = await summarizeAudit({
      reports,
      write: false,
      assembly: false,
      workspace: root,
      output,
    });
    expect(code).toBe(1);
    expect(lines.some((line) => line.startsWith("✗ 端点认领差集（应用 demo"))).toBe(true);
    expect(lines.some((line) => line.includes("settings  有行但没装上"))).toBe(true);
  });

  test("正向：闭包内的需求被装上清单的宿主行认领 → 绿", async () => {
    const { root, reports } = await fixtureWorld(
      { "@morlay/biz": "workspace:^" },
      "export function demoProviders() { return [...provideSetting(), ...provideOther()]; }",
    );
    const { lines, output } = capture();
    const code = await summarizeAudit({
      reports,
      write: false,
      assembly: false,
      workspace: root,
      output,
    });
    expect(code).toBe(0);
    expect(lines.some((line) => line.startsWith("✓ 端点认领差集（应用 demo"))).toBe(true);
    expect(lines.some((line) => line.includes("需求范围 = 依赖闭包 1 个包 / 1 组"))).toBe(true);
  });

  test("对照：应用不依赖那个包（闭包外）→ 那组不算这个应用的需求，不红", async () => {
    const { root, reports } = await fixtureWorld({});
    const { lines, output } = capture();
    const code = await summarizeAudit({
      reports,
      write: false,
      assembly: false,
      workspace: root,
      output,
    });
    expect(code).toBe(0);
    expect(lines.some((line) => line.startsWith("✓ 端点认领差集（应用 demo"))).toBe(true);
    expect(lines.some((line) => line.includes("需求范围 = 依赖闭包 0 个包 / 0 组"))).toBe(true);
  });
});
