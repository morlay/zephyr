// `sessionSearch` 行（上游 `session-search-sqlite` 的适配）：整入口 `provideSessionServer()` 要把它装出来。
//
// 为什么值得钉：`ctx.sessionSearch` 是上游 0.4 新的检索面，模型工具与界面按它取索引字段与上限
// （`capabilities()`）；这一行没装出来时它们拿到的是「没有提供者」，而不是退化成别的检索。
import { AppEnv } from "@morlay/zephyr-app";
import { createTestingAppEnv } from "@morlay/zephyr-app/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionSearch } from "@morlay/dsh-session/contract";
import { provideStorage, StorageJsonDefault } from "@morlay/dsh-storage";
import { provideSessionServer } from "@morlay/dsh-session/server";
import { bootstrapApplication, configure, provide } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";

describe("`sessionSearch` 行（sqlite）", { timeout: 20_000 }, () => {
  test("整入口装出 `sessionSearch`，`capabilities()` 给索引字段与上限", async () => {
    const root = await mkdtemp(join(tmpdir(), "dsh-session-search-"));
    onTestFinished(() => rm(root, { recursive: true, force: true }));
    const app = await bootstrapApplication({
      providers: [
        ...provideStorage(),
        // 整入口里带投影检查点（KV 版），它要 storage 域有一个真后端：用内置 json 后端落临时目录。
        ...provide([StorageJsonDefault])(
          configure(StorageJsonDefault, { root: join(root, "storages") }),
        ),
        ...provideSessionServer(),
        { provide: AppEnv, useValue: createTestingAppEnv({ root: root }) },
      ],
      timeoutMs: 20_000,
    });
    onTestFinished(() => app.dispose().catch(() => {}));

    const search = app.get(SessionSearch);
    expect(search.capabilities()).toMatchObject({
      indexedFields: ["title", "prompt", "response", "thinking", "tool-call"],
      maxLimit: 100,
    });
  });
});
