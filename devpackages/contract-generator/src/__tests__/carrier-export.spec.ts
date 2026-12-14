// 钉**承载者出口的判定**：`SessionId` 这类「本仓契约面转出的类型」必须能被找到。
//
// 为什么要有这份 spec：`commands.endpoint.ts` 的签名里有 `SessionId`，而它既不在上游那份 import 表里、
// 也不由上游包自己转出（`dsh-commands` 的源码只在测试里用过它）。兜底那条路是「本仓哪个承载者的
// 契约面已经转出了它」——而 `SessionId` 只由 `_internal/session-identity.contract.ts` 转出。
// 只扫 `src/contract/*.ts` 一层的写法看不见它，于是产物「签名里有、import 表里没有」（TS2304），
// 重生成一次 `dsh-command` 就断一次。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import { carrierExportingTypeOf } from "../generate.ts";

/**
 * 造一个最小仓库根（含本仓包与承载者），跑完删掉（不用钩子：`vitest/no-hooks` 在本仓是 error）。
 * @param run - 拿到仓库根之后的断言函数。
 * @param extraIndexLines - 追加到承载者 `index.ts` 的转出行（用不同的出口形态钉判据）。
 */
async function withRepo(
  run: (root: string) => Promise<void>,
  extraIndexLines: readonly string[] = [],
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "contract-generator-carrier-"));
  try {
    const files: Readonly<Record<string, string>> = {
      // 消费方：声明了 `@morlay/dsh-session`（G10：没声明就不许写它的出口）。
      "packages/agent/dsh-probe/package.json": JSON.stringify({
        name: "@morlay/dsh-probe",
        dependencies: { "@morlay/dsh-session": "workspace:*" },
      }),
      // 承载者：`SessionId` **只在 `_internal/` 里转出**，`index.ts` 只是 `export *` 它。
      "packages/agent/dsh-session/package.json": JSON.stringify({ name: "@morlay/dsh-session" }),
      "packages/agent/dsh-session/src/contract/index.ts": [
        'export * from "./_internal/index.ts";',
        ...extraIndexLines,
      ].join("\n"),
      "packages/agent/dsh-session/src/contract/_internal/index.ts":
        'export * from "./session-identity.contract.ts";',
      "packages/agent/dsh-session/src/contract/_internal/session-identity.contract.ts":
        'export type SessionId = import("@deepseek-ai/dsh-session").SessionId;',
      // 命名空间转出的那份：文件里**声明了** `SessionEvent`，但顶层只从 `SessionEvents.SessionEvent` 摸得到。
      "packages/agent/dsh-session/src/contract/session.events.ts":
        'export class SessionEvent { readonly type = "session"; }',
    };
    for (const [relative, text] of Object.entries(files)) {
      const path = join(root, relative);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text, "utf8");
    }
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("本仓契约面转出的类型 → 承载者出口", () => {
  test("只住在 `_internal/` 里的 `SessionId` 也找得到（否则端点就是 TS2304）", async () => {
    await withRepo(async (root) => {
      expect(await carrierExportingTypeOf(root, "SessionId", "@morlay/dsh-probe")).toBe(
        "@morlay/dsh-session/contract",
      );
    });
  });

  test("没人转出的名字 → `undefined`（**不猜**：调用方让该成员退回索引访问形态）", async () => {
    await withRepo(async (root) => {
      expect(
        await carrierExportingTypeOf(root, "NeverExported", "@morlay/dsh-probe"),
      ).toBeUndefined();
    });
  });

  test("本包没声明依赖的承载者不算（写出去就是 TS2307）", async () => {
    // 判据「引不动就别假装能引」：把依赖删掉，同一个名字就找不到了。
    await withRepo(async (root) => {
      const path = join(root, "packages/agent/dsh-probe/package.json");
      await writeFile(
        path,
        JSON.stringify({ name: "@morlay/dsh-probe", dependencies: {} }),
        "utf8",
      );
      expect(await carrierExportingTypeOf(root, "SessionId", "@morlay/dsh-probe")).toBeUndefined();
    });
  });

  test("只被 `export * as Ns` 转出的文件不算出口（顶层没有那个名字）", async () => {
    // 实测缺陷：`@morlay/dsh-session/contract` 对 `session.events.ts` 写的是 **命名空间转出**
    // （`export * as SessionEvents from "./session.events.ts"`），那里只有 `SessionEvents.SessionEvent`；
    // 判据按「那个文件里声明了它」判成「承载者已转出」，产物写顶层 import 就是 TS2724。
    await withRepo(
      async (root) => {
        expect(
          await carrierExportingTypeOf(root, "SessionEvent", "@morlay/dsh-probe"),
        ).toBeUndefined();
      },
      ['export * as SessionEvents from "./session.events.ts";'],
    );
  });

  test("同一份文件既 `export *` 又 `export * as` 时仍算转出（顶层那个才是答案）", async () => {
    await withRepo(
      async (root) => {
        expect(await carrierExportingTypeOf(root, "SessionEvent", "@morlay/dsh-probe")).toBe(
          "@morlay/dsh-session/contract",
        );
      },
      [
        'export * as SessionEvents from "./session.events.ts";',
        'export * from "./session.events.ts";',
      ],
    );
  });
});
