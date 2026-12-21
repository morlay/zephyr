// 域表名 `u_<unit>_<table>`：形状照上游，另加 63 字节上限——PostgreSQL 的标识符上限是 63 字节且超长
// 静默截断（两个不同域名截断后可能撞名），SQLite 不限制，但两方言统一在这里拒绝。
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { domainTableName } from "../../data/entities/v3/storage-records.ts";

describe("域表名", () => {
  test("按 `u_<unit>_<table>` 拼", () => {
    expect(domainTableName("workspace", "workspaces")).toBe("u_workspace_workspaces");
  });

  test("恰好 63 字节通过", () => {
    const name = domainTableName("workspace", "t".repeat(63 - "u_workspace_".length));
    expect(name).toHaveLength(63);
  });

  test("超过 63 字节抛可读错：点名 unit、table 与实际字节数", () => {
    const table = "t".repeat(64 - "u_cua_permissions_".length);
    const call = () => domainTableName("cua_permissions", table);
    expect(call).toThrow(/is 64 bytes/u);
    expect(call).toThrow(/63-byte identifier limit/u);
    expect(call).toThrow(/unit 'cua_permissions'/u);
    expect(call).toThrow(new RegExp(`table '${table}'`, "u"));
  });
});
