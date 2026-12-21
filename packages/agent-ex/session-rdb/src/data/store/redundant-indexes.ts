// 冗余索引清理：库里多出来的、与某份保留索引「列 / 表达式 + 唯一性」完全等价的索引。
//
// 为什么要有它：结构对齐（`planSchema`）只做「增」——缺表建表、缺列补列、缺索引补索引，**不删**定义之外
// 多出来的索引。历史版本加过的第二份索引（`*_v2_*`、重复的 `uq_*`）因此一直留在库里，而每一次写事件都要
// 多维护一份 B-tree：实测把 5 万行桥接行复制进 `t_session_events`，清掉一份重复的 `f_event_id` 索引后
// 10.4 s → 2.8 s。
//
// 保守边界：只删「同一列组合、同一唯一性」里确实有另一份被保留项的索引。名字不在 catalog、也没有
// 等价保留项的索引不动——那可能是有人手加的性能索引，删它要人决定。
import {
  dropIndexSql,
  fragment,
  shapeReader,
  type Database,
  type IndexShape,
} from "@morlay/zephyr-rdb";
import { catalog } from "../entities/index.ts";

// 表达式索引的等价文本：去掉双引号与空白。与 framework 的 normalizeIndexExpression 同一口径
// （两方言读回的表达式原文写法不同，比对前都过这一条）。
function normalizeExpression(expression: string): string {
  return expression.replace(/["\s]/gu, "");
}

// 索引的等价身份：列顺序或表达式（表达式按规范化文本比）+ 唯一性（名字不参与）。
// 列索引与表达式索引不是同一种东西（列 f_title 与表达式 lower(f_title) 各自成组、不互相判冗余）。
function identityOf(index: IndexShape): string {
  const target =
    index.expression === undefined
      ? "columns:" + index.columns.join("\u0000")
      : "expr:" + normalizeExpression(index.expression);
  return (index.unique ? "unique:" : "plain:") + target;
}

/** SQLite 由表级 UNIQUE 约束隐式创建的索引：它们不能用 `DROP INDEX` 删。 */
function isImplicitIndex(name: string): boolean {
  return name.startsWith("sqlite_autoindex_");
}

/**
 * 删掉冗余索引。
 *
 * SQLite：同组里有隐式索引（`sqlite_autoindex_*`）时保留隐式那份——唯一性由表定义保证，
 * 显式再建一份是纯重复（`uq_*` 这类历史索引就属于这一支）。PostgreSQL 的约束索引名就是约束本身，
 * 删了等于删约束，所以那一支只删「名字不在 catalog 里」的多余项。
 * @param database - 迁移事务的执行面（打开库 / 运维整理都走它）。
 * @returns 删掉的索引名（幂等：没有冗余项时是空数组）。
 */
export async function dropRedundantIndexes(database: Database): Promise<readonly string[]> {
  const reader = shapeReader(database);
  const sqlite = database.dialect.name === "sqlite";
  const dropped: string[] = [];
  for (const table of catalog) {
    const shape = await database.dialect.readShape(reader, table.name, database.schema);
    if (shape === undefined) continue;
    // catalog 认识的名字：`indexes` 是普通索引，`uniques` 在 SQLite 上可能只是表约束的名字。
    // catalog 的元素类型是「带 indexes / 带 uniques / 两者都没有」的并集，用 `in` 收窄（不是每个表都有这两格）。
    const declared = new Set<string>([
      ...Object.keys("indexes" in table ? (table.indexes ?? {}) : {}),
      ...Object.keys("uniques" in table ? (table.uniques ?? {}) : {}),
    ]);
    const groups = new Map<string, string[]>();
    for (const [name, index] of shape.indexShapes ?? []) {
      const key = identityOf(index);
      const group = groups.get(key);
      if (group === undefined) groups.set(key, [name]);
      else group.push(name);
    }
    for (const names of groups.values()) {
      if (names.length < 2) continue;
      // 保留谁：隐式索引 > catalog 名字；两者都没有就整组不动（人工索引）。
      const implicit = sqlite ? names.filter(isImplicitIndex) : [];
      const keep =
        implicit.length > 0
          ? new Set(implicit)
          : new Set(names.filter((name) => declared.has(name)));
      if (keep.size === 0) continue;
      for (const name of names) {
        if (keep.has(name) || isImplicitIndex(name)) continue;
        await database.run(fragment(dropIndexSql(database.dialect, name, database.schema)));
        dropped.push(name);
      }
    }
  }
  return dropped;
}
