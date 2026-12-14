// 域存储的形状与接管（M5 的四条判据里的三条）：
// ① 域声明的每张表都落成 `u_<unit>_<table>`（按声明遍历）；
// ② 域版本不兼容被拒，错误里带 unit 与两端版本；
// ③ 接管后跑一轮写操作，数据根里除归档外没有新文件。
import { describe, expect, test, createSessionOf } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { SessionId } from "@morlay/dsh-session/contract";
import { SessionTurnOutline } from "@morlay/dsh-session";
import { StorageHub as Storage, StorageDomainPlugin as StorageDomain } from "@morlay/dsh-storage";
import { WorkspacePlugin as Workspace } from "@morlay/dsh-workspace";
import { meta, oneTurnLog } from "@morlay/dsh-session/testing";
import {
  createCtx,
  mountOnto,
  type MountedContext as Context,
} from "../../__tests__/support/base.ts";
import { rowsOf, textOf } from "../../__tests__/support/sqlite.ts";
import { recordView } from "../../data/record.ts";
import { domainTableName } from "../../data/entities/v3/storage-records.ts";
import {
  PROJCACHE_DOMAIN,
  PROJCACHE_TABLE,
} from "../../data/entities/v3/session-projcache-rows.ts";

async function tempRoot(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function tableNames(dbPath: string): string[] {
  const db = new DatabaseSync(dbPath);
  try {
    return rowsOf(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).map(
      (row) => textOf(row, "name"),
    );
  } finally {
    db.close();
  }
}

async function waitFor<T>(read: () => T | undefined, timeoutMs = 3000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error("timed out waiting for the service");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

// 一份「像生产那样装」的宿主：storage hub + 域设施 + 本包的行（会话落盘与 storage 接管）。
async function mountHost(
  dbPath: string,
  options: { workspace?: boolean } = {},
): Promise<{
  ctx: Context;
  root: string;
  dispose: () => Promise<void>;
}> {
  const ctx = createCtx();
  await ctx.plugin(Storage);
  await ctx.plugin(StorageDomain, { backend: "rdb" });
  const fiber = await mountOnto(ctx, { config: { type: "sqlite", path: dbPath } });
  // 投影注册表里有一条投影，检查点才会有内容（没有投影 = 没有检查点行 = 不写库）。注册单位注入
  // `sessionData`（0.3.0），那一行在装配里，所以只能装配之后再挂。
  await ctx.plugin(SessionTurnOutline);
  if (options.workspace === true) await ctx.plugin(Workspace);
  return { ctx: fiber.ctx, root: fiber.root, dispose: () => fiber.dispose() };
}

describe("域声明的表都落成 u_<unit>_<table>", () => {
  test("按声明遍历：workspace 域、一份合成域、本包的投影检查点域", async () => {
    const root = await tempRoot("domain-tables-");
    const dbPath = join(root, "sessions.sqlite");
    const host = await mountHost(dbPath, { workspace: true });
    try {
      // workspace：真域（上游声明两张之外的那一张表），由插件的 `storageDomain.open` 打开。
      const domain = await waitFor(() => host.ctx.storageDomain.get("workspace"));
      await domain.table("workspaces").put("w-shape", {
        path: "/tmp/w-shape",
        title: "w-shape",
        sessionIds: [],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      });

      // 一份合成域：声明两张表，两张都该建出来（表清单只由声明决定，不在这里写死）。
      const tables = ["alpha", "beta"] as const;
      const unit = await host.ctx.storage.backend
        .get("rdb")
        .kv!.open({ name: "shape_probe", version: 1, tables: [...tables], hasGlobal: false });
      await unit.close();

      // 投影检查点：写一次才会建它那张表（域声明驱动，不预建）。
      await createSessionOf(host.ctx, SessionId("shape-checkpoint"), {
        meta: meta("shape-checkpoint"),
        seed: oneTurnLog(),
      });
      await host.ctx.sessions.flush(host.ctx.sessions.get(SessionId("shape-checkpoint"))!);
      await waitFor(() => {
        const names = tableNames(dbPath);
        return names.includes(domainTableName(PROJCACHE_DOMAIN, PROJCACHE_TABLE))
          ? names
          : undefined;
      });

      const names = tableNames(dbPath);
      const declared = [
        { unit: "workspace", tables: ["workspaces"] },
        { unit: "shape_probe", tables: [...tables] },
        { unit: PROJCACHE_DOMAIN, tables: [PROJCACHE_TABLE] },
      ];
      for (const declaration of declared) {
        for (const table of declaration.tables) {
          expect(names, `${declaration.unit}.${table} 的物理表`).toContain(
            domainTableName(declaration.unit, table),
          );
        }
      }
    } finally {
      await host.dispose();
    }
  });
});

describe("域版本戳", () => {
  test("版本不兼容被拒：错误里带 unit 与两端版本", async () => {
    const root = await tempRoot("domain-version-");
    const dbPath = join(root, "sessions.sqlite");
    const host = await mountHost(dbPath);
    try {
      const kv = host.ctx.storage.backend.get("rdb").kv!;
      const first = await kv.open({
        name: "version_probe",
        version: 1,
        tables: ["rows"],
        hasGlobal: false,
      });
      await first.putRecord("rows", "r1", { value: 1 });
      await first.close();

      // 声明版本 2、不接受 1：拒绝，且报错里能读出「哪个域、介质上是几、要求几」。
      await expect(
        kv.open({ name: "version_probe", version: 2, tables: ["rows"], hasGlobal: false }),
      ).rejects.toThrow(/version_probe.*stamped version 1.*descriptor version 2/u);

      // 同一份介质、声明里接受 1：能开，数据还在（兼容版本不是「重写一遍」）。
      const compatible = await kv.open({
        name: "version_probe",
        version: 2,
        tables: ["rows"],
        hasGlobal: false,
        compatibleVersions: [1],
      });
      expect((await compatible.loadAll()).tables["rows"]).toEqual({ r1: { value: 1 } });
      await compatible.close();
    } finally {
      await host.dispose();
    }
  });
});

describe("写即落库", () => {
  test("接管后跑一轮写操作：数据根里只有会话库，没有 storages 目录", async () => {
    const root = await tempRoot("write-through-");
    const dbDir = join(root, "sessions");
    await mkdir(dbDir, { recursive: true });
    const dbPath = join(dbDir, "sessions.sqlite");
    const host = await mountHost(dbPath, { workspace: true });
    try {
      // 一轮真实写：建工作区、建会话、归档（workspace 域的 global → 会话行写穿）。
      const registry = await waitFor(() => {
        const view = recordView(host.ctx.get("workspaceRegistry"));
        const create = view?.["create"];
        const archiveSession = view?.["archiveSession"];
        if (typeof create !== "function" || typeof archiveSession !== "function") return undefined;
        return {
          create: (path: string): unknown => Reflect.apply(create, view, [path]),
          archiveSession: (sessionId: SessionId): unknown =>
            Reflect.apply(archiveSession, view, [sessionId]),
        };
      });
      await registry.create(root);
      const sessionId = SessionId("write-through");
      await createSessionOf(host.ctx, sessionId, { meta: meta("write-through", root) });
      await host.ctx.sessions.flush(host.ctx.sessions.get(sessionId)!);
      await registry.archiveSession(sessionId);

      // 判据落在数据根上：顶层只有 `sessions/`（没有任何 storages 目录或零散 json），
      // `sessions/` 里只有库文件与它的日志边角文件。
      expect((await readdir(root)).sort()).toEqual(["sessions"]);
      const inside = (await readdir(dbDir)).sort();
      expect(inside.length).toBeGreaterThan(0);
      expect(inside.filter((name) => !name.startsWith("sessions.sqlite"))).toEqual([]);
    } finally {
      await host.dispose();
    }
  });
});
