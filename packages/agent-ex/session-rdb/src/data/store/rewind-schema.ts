// rewind（就地截断）+ 软删的**一次 schema 变更**：
//
// 1. `t_session_events` 加 `f_deleted_at`（NOT NULL DEFAULT 0）并把唯一约束改成三元
//    `(f_session_id, f_sequence, f_deleted_at)`；
// 2. `t_session_inheritance` 加 `f_upto_event_id` 并**回填**（切点那一行的事件 id）。
//
// 为什么必须重建桥接表：SQLite 的表内 UNIQUE 约束建在 `sqlite_autoindex_*` 上，`DROP INDEX` 删不掉，
// 只能「建新表 → 搬数据 → 换名」（实测真机 101 万行：搬 2.7 s + 建索引 1.4 s）。
// **保留 `f_id` 原值**：有读路径按 `f_id` 走增量，跳号会断。
//
// PostgreSQL 不需要重建：约束是命名约束，`ALTER TABLE … DROP/ADD CONSTRAINT` 即可。
import { E, fragment, shapeReader, type Database } from "@morlay/zephyr-rdb";
import { sessionEvents, sessionInheritance } from "../entities/index.ts";
import { bridgeAtSeq, prefixLengthOf } from "./inheritance.ts";
import { ensureIndexes, rebuildTable } from "./table-rebuild.ts";

const UNIQUE_NAME = "uq_session_events_session_sequence";

/**
 * 把桥接表与继承表收敛到软删形态（幂等：已经是新形状就跳过）。
 * @param database - 迁移事务的执行面（整段一个事务）。
 * @returns 这次是否真的改过。
 */
// 子会话自己的首行 seq（没有自己的行时 undefined）：用来核对「前缀边界」与「自己的起点」是否对齐。
async function firstOwnSeqOf(database: Database, child: string): Promise<number | undefined> {
  const links = sessionEvents.table(database);
  for await (const row of links
    .select({ seq: links.f_sequence })
    .where(E.and(E.eq(links.f_session_id, child), E.eq(links.f_deleted_at, 0)))
    .orderBy(links.f_sequence)
    .limit(1)) {
    return row.seq;
  }
  return undefined;
}

// 还有没有「没盖章」的继承行（空串 = 迁移时父有缺口 / 还没来得及回填）。
async function hasUnstampedInheritance(database: Database): Promise<boolean> {
  const handle = sessionInheritance.table(database);
  for await (const row of handle
    .select({ one: handle.f_session_id })
    .where(E.eq(handle.f_upto_event_id, ""))
    .limit(1)) {
    void row;
    return true;
  }
  return false;
}

export async function applyRewindSchema(
  database: Database,
  options: { readonly warn?: (message: string) => void } = {},
): Promise<boolean> {
  const reader = shapeReader(database);
  const eventsShape = await database.dialect.readShape(reader, sessionEvents.name, database.schema);
  const inheritanceShape = await database.dialect.readShape(
    reader,
    sessionInheritance.name,
    database.schema,
  );
  // **幂等判据是「表级唯一约束的列形状」，不是「列在不在」**：`runMigrations` 里 `ensureSchema` 先跑，
  // 它会在旧表上补 `f_deleted_at` 列、再建一个三元唯一**索引**。按列判会看到「已经有了」就跳过重建，
  // 而旧的两列 `sqlite_autoindex` 还在 → 升级后第一次软删同 seq 写新行直接撞 UNIQUE（报的是 SQLite
  // constraint、不是域码）。所以判据是：**存在三元唯一索引、且不存在只含前两列的唯一索引**。
  const indexShapes = eventsShape?.indexShapes;
  const uniqueIndexes =
    indexShapes === undefined
      ? []
      : [...indexShapes.values()].filter((index) => index.unique);
  const hasLiveUnique = uniqueIndexes.some(
    (index) =>
      index.columns.length === 3 &&
      index.columns[0] === "f_session_id" &&
      index.columns[1] === "f_sequence" &&
      index.columns[2] === "f_deleted_at",
  );
  const hasLegacyUnique = uniqueIndexes.some(
    (index) =>
      index.columns.length === 2 &&
      index.columns[0] === "f_session_id" &&
      index.columns[1] === "f_sequence",
  );
  const needsEvents = !hasLiveUnique || hasLegacyUnique;
  // **继承行的判据不能只看「列在不在」**：`ensureSchema` 先跑，它会把 `f_upto_event_id` 这一列补上
  // （`NOT NULL DEFAULT ''`）——只看列就会跳过回填，留下一库「永久免检」的空串。
  // 所以还要求「没有待回填的空串」；空串只可能来自没盖章（父有缺口），条数很少，重扫一遍是便宜的。
  const hasUptoEventColumn = inheritanceShape?.columns.has("f_upto_event_id") === true;
  const needsInheritance =
    !hasUptoEventColumn || (await hasUnstampedInheritance(database));
  if (!needsEvents && !needsInheritance) return false;

  if (needsEvents) {
    if (database.dialect.name === "sqlite") {
      // 重建是 4 s 量级、而默认 `busy_timeout` 是 5 s：另一实例正在写就会 BUSY。开工前临时抬到 60 s。
      await database.run(fragment("PRAGMA busy_timeout = 60000"));
      // 新表按定义建（三元唯一约束内联），旧表没有 `f_deleted_at` 这一列 → 搬数据时补 0。
      await rebuildTable(database, sessionEvents, {
        suffix: "__rewind",
        selectOf: (column) => (column === "f_deleted_at" ? "0" : `"${column}"`),
      });
    } else {
      const target = database.dialect.tableName(sessionEvents.name, database.schema);
      // **bigint**：与表定义同一口径。PG 的 `integer` 是 32 位，`Date.now()` ≈ 1.8e12 直接溢出。
      await database.run(
        fragment(`ALTER TABLE ${target} ADD COLUMN "f_deleted_at" bigint NOT NULL DEFAULT 0`),
      );
      // `ensureSchema` 对 `uniques` 建的是**唯一索引**（`migrate.ts` 的 `create-index`），不是命名约束：
      // 所以这里先按索引名删（`DROP INDEX`），再按名字补一条约束。只写 `DROP CONSTRAINT` 会在真库上删不掉、
      // 随后 `ADD CONSTRAINT` 撞名。
      await database.run(fragment(`DROP INDEX IF EXISTS "${UNIQUE_NAME}"`));
      await database.run(fragment(`ALTER TABLE ${target} DROP CONSTRAINT IF EXISTS "${UNIQUE_NAME}"`));
      await database.run(
        fragment(
          `ALTER TABLE ${target} ADD CONSTRAINT "${UNIQUE_NAME}" UNIQUE ("f_session_id", "f_sequence", "f_deleted_at")`,
        ),
      );
    }
  }

  if (needsInheritance) {
    const target = database.dialect.tableName(sessionInheritance.name, database.schema);
    // 老库加 NOT NULL 列必须有 default：先补空串，再逐条回填成真实的事件 id。
    // 列已经在了（`ensureSchema` 补的 / 上次回填后留了空串）就只做回填。
    if (!hasUptoEventColumn) {
      await database.run(
        fragment(`ALTER TABLE ${target} ADD COLUMN "f_upto_event_id" text NOT NULL DEFAULT ''`),
      );
    }
    // 继承行数量很小（真机 4 条），逐行读切点那一行就够了。
    const table = sessionInheritance.table(database);
    const rows: { child: string; uptoSeq: number }[] = [];
    for await (const row of table.select({ child: table.f_session_id, uptoSeq: table.f_upto_seq })) {
      rows.push({ child: row.child, uptoSeq: row.uptoSeq });
    }
    const parents = new Map<string, string>();
    for await (const row of table.select({ child: table.f_session_id, parent: table.f_parent_session_id })) {
      parents.set(row.child, row.parent);
    }
    // 回填是「按现状盖章」，所以要两道校验都过才写：
    // ① 父视图覆盖 `[0, upto_seq]`（行数 == upto_seq + 1）—— 否则盖的是缺口上的那一行；
    // ② 子会话自己的首行 seq == upto_seq + 1 —— 否则父与子的边界本来就不对齐，盖上去也挡不住替换。
    // 两者有一不过：留空串（读路径退回只比 seq 并 warn），并把条数记进日志。
    let stamped = 0;
    let skipped = 0;
    for (const row of rows) {
      const parent = parents.get(row.child);
      if (parent === undefined) continue;
      const covered = (await prefixLengthOf(database, parent, row.uptoSeq)) >= row.uptoSeq + 1;
      const aligned = (await firstOwnSeqOf(database, row.child)) === row.uptoSeq + 1;
      const at = covered && aligned ? await bridgeAtSeq(database, parent, row.uptoSeq) : undefined;
      if (at === undefined) {
        skipped += 1;
        continue;
      }
      await table.update(
        { f_upto_event_id: at.fEventId },
        E.eq(table.f_session_id, row.child),
      );
      stamped += 1;
    }
    if (skipped > 0) {
      options.warn?.(
        "会话继承：回填切点事件 id 时跳过 " +
          String(skipped) +
          " 条（父视图缺口或边界不对齐），已盖章 " +
          String(stamped) +
          " 条",
      );
    }
  }

  // 索引补齐（重建表之后按定义建；PG 那一支只加列，不动索引）。
  await ensureIndexes(database, sessionEvents);
  await ensureIndexes(database, sessionInheritance);
  return true;
}