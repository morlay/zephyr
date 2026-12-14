// 钉**值令牌那一支的判据**：上游那个名字只有「值身份」时才用 `InjectionToken`。
//
// 为什么要有这份 spec：判据曾经按 `ctx.provide(键, …)`（**发布方式**）判，把全仓 15 个
// class / interface 的 `Context` 面误判成了令牌。用户的判据是硬的一条——
// 「上游是类型的，就没有可能用 `InjectionToken`，`InjectionToken` 只有纯 plain-object 用的」。
// 于是两件事各钉一份：判据（`upstreamValueOnlyOf`）与渲染（`renderValueToken`）。
//
// **此支当前没有真实产物**：带类型身份的 15 条都改投影成抽象类了，纯值那一档（zod schema /
// plain-object）还没被映射到——不做这条单测，这一支就是没人跑过的死路。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import type { UpstreamFacts } from "../facts.ts";
import { upstreamValueOnlyOf } from "../generate.ts";
import { parsePackage } from "../project.ts";
import { renderValueToken } from "../render.ts";

/** 一份最小事实。 */
const facts: UpstreamFacts = {
  name: "@deepseek-ai/dsh-probe",
  dir: "packages/probe/probe",
  hasRemoteFace: false,
  contextServices: [],
  brandModulePath: null,
  brandCastFunctions: [],
};

/**
 * 造一个夹具上游包（`src/**` 下摆好源码），跑完删掉（不用钩子：`vitest/no-hooks` 在本仓是 error）。
 * @param run - 用例主体，入参是包目录。
 * @param extra - 额外摆进去的文件（相对 `src` 的路径 → 源码）；只给需要的用例。
 */
async function withProbePackage(
  run: (packageDir: string) => Promise<void>,
  extra: Readonly<Record<string, string>> = {},
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "contract-generator-value-"));
  try {
    const sources: Readonly<Record<string, string>> = {
      // **两层深路径**：单层 `readdir(src)` 扫不到它。
      "src/client/service.ts": ["export interface ILayout {", "  measure(): number;", "}"].join(
        "\n",
      ),
      // **深路径里的值**：真值令牌住的正是这种位置（实测 `src/tool-registration.ts`）。
      "src/tool-registration.ts": "export const CuaPrograms = { register(): void {} };",
      // `__tests__` 跳过：名字只在这里出现 → 判不出。
      "src/__tests__/probe.spec.ts": "export const TestOnlyValue = 1;",
      // **同名值 + 同名类型**：类型身份优先（有它就是类型，永不令牌）。
      "src/mixed.ts": [
        "export const MixedThing = { a: 1 };",
        "export type MixedThing = { a: number };",
      ].join("\n"),
    };
    for (const [relative, text] of Object.entries({ ...sources, ...extra })) {
      const path = join(root, relative);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text, "utf8");
    }
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("判据：上游那个名字的**声明身份**（不看怎么发布它）", () => {
  test("深路径照样扫得到：`src/tool-registration.ts` 的值 → `value`，`src/client/service.ts` 的 interface → `type`", async () => {
    await withProbePackage(async (packageDir) => {
      const files = await parsePackage(packageDir);
      // 深路径里的值：单层 `readdir` 会漏掉它（那正是 5 个真令牌判错的原因）。
      expect(upstreamValueOnlyOf(files, "CuaPrograms")).toBe("value");
      // 两层深路径里的 interface：有类型身份 → 抽象类契约那一支。
      expect(upstreamValueOnlyOf(files, "ILayout")).toBe("type");
    });
  });

  test("`.d.ts` 与 `.ts` 一视同仁：声明树（`target/dts`）本身就是 `.d.ts`", async () => {
    await withProbePackage(
      async (packageDir) => {
        const files = await parsePackage(packageDir);
        // **声明身份只看「有没有类型声明」，不看它是 `.ts` 还是 `.d.ts`**：上游声明树整个是 `.d.ts`，
        // 而「上游源码里不该有 `.d.ts`」是同步链的红线（残留文件会让这里读到与源码不同步的两份声明），
        // 不在生成器里兜。
        expect(files.some((file) => file.path.endsWith(".d.ts"))).toBe(true);
        expect(upstreamValueOnlyOf(files, "CuaPrograms")).toBe("type");
      },
      // 同一个名字在 `.d.ts` 侧补一个 interface：读它就把值翻成「有类型身份」。
      { "src/tool-registration.d.ts": "export interface CuaPrograms { register(): void }" },
    );
  });

  test("同名值 + 同名类型 → `type`（有类型身份就永远不用 `InjectionToken`）", async () => {
    await withProbePackage(async (packageDir) => {
      const files = await parsePackage(packageDir);
      expect(upstreamValueOnlyOf(files, "MixedThing")).toBe("type");
    });
  });

  test("只在 `__tests__` 里出现、或根本不存在的名字 → `unknown`（**不许默认当值令牌**）", async () => {
    await withProbePackage(async (packageDir) => {
      const files = await parsePackage(packageDir);
      // `unknown` 是「判不出」：调用方据此把它报进不可判定清单，而不是落成令牌。
      expect(upstreamValueOnlyOf(files, "TestOnlyValue")).toBe("unknown");
      expect(upstreamValueOnlyOf(files, "NeverDeclared")).toBe("unknown");
    });
  });
});

describe("渲染：纯值契约 → `InjectionToken<typeof X>`", () => {
  test("**值形态**（上游只有值身份）用 `typeof`，且**经别名**引用（同名 const 会 TS7022 自引）", () => {
    const text = renderValueToken(facts, "dshHomePath", "dshHomePath", "DshHomePath", {
      asValue: true,
    });
    // **值形态的 import 不带 `type`**：`import type` 只能取类型位置，`typeof` 取的是值。
    expect(text).toContain("import { dshHomePath as dshHomePathType }");
    expect(text).toContain(
      'export const DshHomePath = InjectionToken<typeof dshHomePathType>("dshHomePath");',
    );
  });

  test("**类型形态**（plain-object 值槽，有类型身份）用 `import type` + `InjectionToken<X>`，不写 `typeof`", () => {
    // `configuredAgentIdentities` 就属这类：`interface … extends Readonly<Record<…>> {}` —— 纯数据但没有值身份。
    const text = renderValueToken(facts, "storageDomain", "DomainFacility", "DomainFacility");
    expect(text).toContain("import type { DomainFacility as DomainFacilityType }");
    expect(text).toContain('InjectionToken<DomainFacilityType>("storageDomain")');
    expect(text).not.toContain("typeof");
  });

  test("**不写 `abstract class`、不写覆盖守卫**（没有成员可守）", () => {
    const text = renderValueToken(facts, "dshHomePath", "dshHomePath", "DshHomePath");
    expect(text).not.toContain("abstract class");
    expect(text).not.toContain("Covered");
  });

  test("名字用 **`Context` 的键**，不是类名", () => {
    // 键 `dshHomePath` 与类名 `DshHomePath` 大小写不同：注入名必须是键。
    const text = renderValueToken(facts, "dshHomePath", "dshHomePath", "DshHomePath");
    expect(text).toContain('("dshHomePath")');
    expect(text).not.toContain('("DshHomePath")');
  });

  test("带 @generated 头注", () => {
    const text = renderValueToken(facts, "dshPath", "dshPath", "DshPath");
    expect(text).toContain("@generated by @local/contract-generator");
  });
});
