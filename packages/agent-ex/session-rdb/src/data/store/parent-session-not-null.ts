// `f_parent_session` 改成 `NOT NULL DEFAULT ''`：空串 = 没有父。
//
// 为什么要它：可空让「没有父」与「不知道父」两件事撞在同一个 NULL 上，孤儿判据只能靠猜
// （真机上就是「父一删、子代理会话跟着永久消失」与「NULL 的那批下次整理被删光」两种事故）。
// 改成空串之后，「有父」永远是一个能 join 的真 id，判据与索引都直接了当。
//
// 两条方言两条路，都由 `zephyr-rdb` 生成语句：
// - SQLite 改不动列约束，只能整表重写（`rebuildTable`；搬数据时用 `selectOf` 把 NULL 折成空串）；
// - PostgreSQL 直接改列（`SET DEFAULT` / `UPDATE` / `SET NOT NULL`），三者都幂等。
// 幂等判据：列已经满足「NOT NULL + 默认值是空串」就跳过（重建是几百行的一次性动作，不该每次打开都做）。
import { fragment, rebuildTable, shapeReader, type Database } from "@morlay/zephyr-rdb";
import { sessions } from "../entities/index.ts";

/**
 * 把 `t_sessions.f_parent_session` 收敛成 `NOT NULL DEFAULT ''`。
 * @param database - 迁移事务的执行面。
 * @returns 这次是否真的重建 / 改过列（幂等：已经合规就 `false`）。
 */
export async function normalizeParentSessionColumn(database: Database): Promise<boolean> {
  if (await columnCompliant(database)) return false;
  if (database.dialect.name === "sqlite") {
    // 老库的 NULL 要在搬数据时折成空串：新表的列是 `NOT NULL DEFAULT ''`，不折会插入失败。
    // 逐列搬运表达式是框架层 `selectOf` 的唯一用途（PostgreSQL 那条分支不搬数据，所以不用它）。
    await rebuildTable(database, sessions, {
      selectOf: (column) =>
        column === "f_parent_session"
          ? `COALESCE(${database.dialect.quote(column)}, '')`
          : database.dialect.quote(column),
    });
  } else {
    const target = database.dialect.tableName(sessions.name, database.schema);
    await database.run(
      fragment(`UPDATE ${target} SET "f_parent_session" = '' WHERE "f_parent_session" IS NULL`),
    );
    await database.run(
      fragment(`ALTER TABLE ${target} ALTER COLUMN "f_parent_session" SET DEFAULT ''`),
    );
    await database.run(
      fragment(`ALTER TABLE ${target} ALTER COLUMN "f_parent_session" SET NOT NULL`),
    );
  }
  return true;
}

// 两方言同一个判据：列不可空、且默认值是空串字面量（PostgreSQL 读回来带 `::text`，SQLite 就是 `''`）。
async function columnCompliant(database: Database): Promise<boolean> {
  const shape = await database.dialect.readShape(
    shapeReader(database),
    sessions.name,
    database.schema,
  );
  const column = shape?.columnShapes?.get("f_parent_session");
  if (column === undefined) return false;
  const defaultValue = (column.defaultValue ?? "").replace(/::[a-z_ ]+(?:\(\d+\))?$/iu, "");
  return column.notNull && defaultValue === "''";
}
