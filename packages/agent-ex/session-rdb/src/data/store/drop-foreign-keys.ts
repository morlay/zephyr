// 历史库去外键：一次性的表重建（SQLite 整表重写 / PostgreSQL 删约束），语句由 `zephyr-rdb` 的
// `rebuildTable` 按表定义生成——这里只剩「判定」：哪张表真的带着外键。
//
// 为什么要有它：外键在本仓已经**不支持**（`zephyr-rdb` 的 `defineTable` 拒绝、SQLite 也不再
// `PRAGMA foreign_keys = ON`），但历史库的表定义文本里还留着 `REFERENCES`。外键只能内联在建表语句里，
// 摘掉它必须重建表（PostgreSQL 是命名约束，删约束即可）——两条等价路径都在框架层。
//
// **在打开路径上跑**：表结构必须在任何读写之前定稿，半迁移的库会带着外键写下去。代价是一次性的：
// `t_events` / `t_session_events` 是百万行级，重建是分钟级动作，升级后的第一次打开会慢。
import { rebuildTable, shapeReader, type Database } from "@morlay/zephyr-rdb";
import { catalog } from "../entities/index.ts";

/**
 * 摘掉历史库里的外键，返回动过的表数。
 *
 * 幂等：没有外键的表直接跳过（第二次调用是空操作）。
 * @param database - 迁移事务的执行面。
 * @returns 重建 / 删过约束的表数。
 */
export async function dropForeignKeys(database: Database): Promise<number> {
  const reader = shapeReader(database);
  let changed = 0;
  for (const table of catalog) {
    const shape = await database.dialect.readShape(reader, table.name, database.schema);
    if (shape === undefined || (shape.foreignKeys ?? []).length === 0) continue;
    await rebuildTable(database, table);
    changed += 1;
  }
  return changed;
}
