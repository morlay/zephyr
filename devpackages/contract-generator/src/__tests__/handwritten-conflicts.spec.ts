// 钉**手写冲突闸的判据**：两个面的手写物地位不同，判据不能共用一条。
//
// 为什么要有这份 spec：
// - 只迁移契约面时 `endpointFiles` 为空，`src/endpoint/` 下所有手写端点文件都成了孤儿，整包 `--write`
//   被挡住（债 `20261207-只迁移契约面时endpoint冲突闸会挡住写盘.md`）；
// - 端点面的手写物是**常态**（全仓 10 个 `*.endpoint.client.ts` 带 `inject(Remote)`，不能搬进
//   `_internal/`——那里被端点面 `export *`，宿主半会跟着拖进 client 依赖）。
// 所以：契约面报「错位的孤儿」，端点面只报「会被覆盖的同名物」。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { handwrittenConflicts } from "../generate.ts";

/** 夹具包目录（相对仓库根）。 */
const LAYER = "packages/agent/dsh-probe";

/**
 * 造一个带了手写物的仓库根，跑完删掉（不用钩子：`vitest/no-hooks` 在本仓是 error）。
 * @param files - 面 → 文件名（都**不带** `@generated` 头注）。
 * @param run - 用例主体，入参是仓库根。
 */
async function withHandwritten(
  files: Readonly<Record<string, readonly string[]>>,
  run: (root: string) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "contract-generator-conflict-"));
  try {
    for (const [face, names] of Object.entries(files)) {
      const dir = join(root, LAYER, "src", face);
      await mkdir(dir, { recursive: true });
      for (const name of names) {
        await writeFile(join(dir, name), "export class Probe {}", "utf8");
      }
    }
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("手写冲突闸：按面判", () => {
  test("端点面：本轮不产（清单为空）→ 手写端点文件一条都不报", async () => {
    await withHandwritten({ endpoint: ["probe.endpoint.ts"] }, async (root) => {
      expect(await handwrittenConflicts(root, LAYER, [], "endpoint")).toEqual([]);
    });
  });

  test("端点面：手写物是常态，**不同名**不报；**同名**才报（会被覆盖）", async () => {
    await withHandwritten(
      { endpoint: ["probe.endpoint.client.ts", "mine.endpoint.ts"] },
      async (root) => {
        expect(
          await handwrittenConflicts(
            root,
            LAYER,
            ["probe.endpoint.ts", "mine.endpoint.ts"],
            "endpoint",
          ),
        ).toEqual(["mine.endpoint.ts"]);
      },
    );
  });

  test("契约面：手写契约该住 `_internal/`，目录里任何手写 `*.contract.ts` 都报", async () => {
    await withHandwritten({ contract: ["orphan.contract.ts"] }, async (root) => {
      expect(await handwrittenConflicts(root, LAYER, ["probe.contract.ts"], "contract")).toEqual([
        "orphan.contract.ts",
      ]);
    });
  });

  test("位置定义面：目录由调用方给（`src/ui/slots`），只放生成物、手写 `*.slots.ts` 同一条判据", async () => {
    await withHandwritten({ "ui/slots": ["orphan.slots.ts"] }, async (root) => {
      expect(
        await handwrittenConflicts(root, LAYER, ["probe.slots.ts"], "slots", "src/ui/slots"),
      ).toEqual(["orphan.slots.ts"]);
    });
  });

  test("位置定义面：zephyr-ui 的 `src/client/slots/definitions` 同样按传入目录判", async () => {
    await withHandwritten(
      { "client/slots/definitions": ["orphan.slots.ts"] },
      async (root) => {
        expect(
          await handwrittenConflicts(
            root,
            LAYER,
            ["probe.slots.ts"],
            "slots",
            "src/client/slots/definitions",
          ),
        ).toEqual(["orphan.slots.ts"]);
      },
    );
  });
});
