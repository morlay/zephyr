import { rm } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { createPostgresTestDatabase } from "@morlay/zephyr-rdb/testing";
import {
  fingerprintHex,
  fragment,
  IDENTITY_MISMATCH_CODE,
  inspectIdentity,
  openDatabase,
  readMigrationSource,
} from "@morlay/zephyr-rdb";

describe("库身份（SQLite）", () => {
  test("首次打开认领库身份，重开校验通过；版本或身份不符即拒绝", async () => {
    const path = `/tmp/zephyr-rdb-identity-${String(Date.now())}.sqlite`;
    const identity = { name: "better-session", version: 3 };
    try {
      const first = await openDatabase({ dialect: "sqlite", path, identity });
      try {
        expect(await first.readIdentity()).toEqual({
          fingerprint: fingerprintHex("better-session"),
          version: 3,
        });
      } finally {
        await first.close();
      }

      const reopened = await openDatabase({ dialect: "sqlite", path, identity });
      try {
        expect((await reopened.readIdentity())?.version).toBe(3);
      } finally {
        await reopened.close();
      }

      await expect(
        openDatabase({ dialect: "sqlite", path, identity: { ...identity, version: 4 } }),
      ).rejects.toMatchObject({ kind: "identity", code: IDENTITY_MISMATCH_CODE });
      await expect(
        openDatabase({ dialect: "sqlite", path, identity: { name: "other", version: 3 } }),
      ).rejects.toMatchObject({ kind: "identity", code: IDENTITY_MISMATCH_CODE });
    } finally {
      await rm(path, { force: true });
    }
  });

  test("没有配置 identity 时不动库身份", async () => {
    const path = `/tmp/zephyr-rdb-identity-none-${String(Date.now())}.sqlite`;
    try {
      const database = await openDatabase({ dialect: "sqlite", path });
      try {
        expect(await database.readIdentity()).toBeUndefined();
        expect(await inspectIdentity(database)).toBeUndefined();
        await expect(readMigrationSource(database, [])).rejects.toMatchObject({
          kind: "unsupported",
        });
        expect(await database.sqlitePragma("user_version")).toBe(0);
        expect(await database.sqlitePragma("application_id")).toBe(0);
      } finally {
        await database.close();
      }
    } finally {
      await rm(path, { force: true });
    }
  });
});

describe.skipIf(process.env.TEST_PG_URL === undefined)("库身份（PostgreSQL）", () => {
  test("认领前区分空身份、已有身份、保留注释与损坏的身份", async () => {
    const temporary = await createPostgresTestDatabase();
    const db = await openDatabase({
      dialect: "postgres",
      connectionString: temporary.connectionString,
    });
    try {
      await db.run(fragment("COMMENT ON SCHEMA public IS 'standard public schema'"));
      expect(await inspectIdentity(db)).toBeUndefined();
      await db.writeIdentity({ name: "notes", version: 1 });
      expect(await inspectIdentity(db)).toEqual({
        fingerprint: fingerprintHex("notes"),
        version: 1,
      });
      for (const text of ["reserved", "zephyr-rdb:123:1:extra", "zephyr-rdb:123:01"]) {
        await db.run(fragment(`COMMENT ON SCHEMA public IS '${text}'`));
        expect(await inspectIdentity(db)).toBe("conflict");
      }
    } finally {
      await db.close();
      await temporary.drop();
    }
  });

  test("schema 注释存身份：重开校验通过，版本不符拒绝", async () => {
    const testDatabase = await createPostgresTestDatabase();
    const config = {
      dialect: "postgres" as const,
      connectionString: testDatabase.connectionString,
      identity: { name: "better-session", version: 1 },
    };
    try {
      const first = await openDatabase(config);
      try {
        expect(await first.readIdentity()).toEqual({
          fingerprint: fingerprintHex("better-session"),
          version: 1,
        });
      } finally {
        await first.close();
      }
      const reopened = await openDatabase(config);
      await reopened.close();
      await expect(
        openDatabase({ ...config, identity: { name: "better-session", version: 2 } }),
      ).rejects.toMatchObject({ kind: "identity", code: IDENTITY_MISMATCH_CODE });
    } finally {
      await testDatabase.drop();
    }
  });
});
