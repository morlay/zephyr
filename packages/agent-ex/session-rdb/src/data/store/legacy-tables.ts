// v4 收尾（打开路径上的迁移）：删掉 v3 的旧表并**对账**，成功后把结构版本写成 4。
//
// 对账口径（`.agents/designs/20261209-结构迁移与版本.md` 的「设计与边界」8：删表前对账）：会话数 / 事件数 / 桥接行数 / 回合数 / 继承数 / 域记录数在删表前后
// 必须逐项相等；任何一项不等就抛错——整条迁移回滚、不记账，下次打开重试（数据一行没少）。
//
// 写版本：`writeIdentity({ name, version: SCHEMA_VERSION })`（SQLite = application_id + user_version，
// PG = schema 注释）。打开库不改写 `user_version`，只有这里会（成功收尾时）。
import { fragment, type Database } from "@morlay/zephyr-rdb";
import {
  events,
  sessionEvents,
  sessionInheritance,
  sessionTurns,
  sessions,
  unitGlobals,
} from "../entities/index.ts";
import { SCHEMA_VERSION, SESSION_LIBRARY_NAME } from "../version.ts";

// v3 留下的旧表（会话库自己的语义表 + 旧域存储 + 旧检查点 + 更早的账本残留）。只用于删：这一版不再定义它们。
const LEGACY_TABLES = [
  // 会话库自己的 5 张语义表（workspace / schedule / cua 授权域搬走之后就没用了）。
  // 旧 PG 库里的关联表可能仍引用工作区表，先删关联表。
  "t_workspace_sessions",
  "t_workspaces",
  "t_workspace_state",
  "t_schedule_tasks",
  "t_storage_globals",
  // 旧域存储 2 张 + 旧检查点 1 张（搬进 `units` / `unit_globals` / `u_*` 之后就没用了）。
  "t_storage_records",
  "t_storage_units",
  "t_session_projcache_row",
  // cua 授权的旧表：**只删不搬**——新形状里 cua 域的 global 早已是 `{"migrated":true,"applications":{}}`，
  // 那条历史权限记录本来就不可见，全仓也没有生产代码再引用这张表。所以它**不进** `LEGACY_EXPECTS`
  // 的对账（对账是「搬完没搬完」的守卫，这张表没有搬运这一步）。
  "t_cua_permissions",
  // 更早的结构残留：drizzle 账本与 schema 标记。
  "__drizzle_migrations",
  "t_schema_meta",
] as const;

/** 一次收尾的结果：删了哪些表、对账的六项。 */
export interface LegacyCleanupReport {
  readonly dropped: readonly string[];
  readonly counts: Readonly<Record<string, number>>;
}

/**
 * 删旧表 + 对账 + 写结构版本（迁移清单的最后一步，可重跑）。
 *
 * 重跑安全：旧表已经不在时这一项是空动作，对账照做（数字仍必须相等），版本写仍是 4。
 * @param rdb - 迁移事务的执行面。
 * @returns 删掉的表与对账数字。
 */
export async function dropLegacyTables(rdb: Database): Promise<LegacyCleanupReport> {
  const before = await auditCounts(rdb);
  // 先判「旧表里的行有没有搬完」——这一步不通过就不许删（否则域数据静默丢失）。
  await assertLegacyMigrated(rdb);
  const objects = new Set(await rdb.objectNames());
  const dropped: string[] = [];
  for (const name of LEGACY_TABLES) {
    if (!objects.has(name)) continue;
    await rdb.run(fragment(`DROP TABLE IF EXISTS ${tableRef(rdb, name)}`));
    dropped.push(name);
  }
  const after = await auditCounts(rdb);
  for (const key of Object.keys(before)) {
    if (before[key] !== after[key]) {
      throw new Error(
        "session-rdb: 删旧表前后的 " +
          key +
          " 对不上（" +
          String(before[key]) +
          " → " +
          String(after[key]) +
          "）；这条迁移回滚、不记账",
      );
    }
  }
  // 收尾：结构版本 = 4（打开库不改写它，只有这里写）。
  await rdb.writeIdentity({ name: SESSION_LIBRARY_NAME, version: SCHEMA_VERSION });
  return { dropped, counts: after };
}

// 对账的各项：全部走 `COUNT(*)`（PG 的 COUNT 是 int8，这里转成 number）。
async function auditCounts(rdb: Database): Promise<Record<string, number>> {
  return {
    sessions: await countOf(rdb, sessions.name),
    events: await countOf(rdb, events.name),
    bridges: await countOf(rdb, sessionEvents.name),
    turns: await countOf(rdb, sessionTurns.name),
    inheritance: await countOf(rdb, sessionInheritance.name),
    ...(await domainRowCounts(rdb)),
  };
}

async function countOf(rdb: Database, name: string): Promise<number> {
  const rows = await rdb.read<{ n: number | bigint }>(
    fragment(`SELECT COUNT(*) AS n FROM ${tableRef(rdb, name)}`),
  );
  return Number(rows[0]?.n ?? 0);
}

function tableRef(rdb: Database, name: string): string {
  const { dialect, schema } = rdb;
  if (/^[a-z][a-z0-9_]*$/u.test(name)) return dialect.tableName(name, schema);

  // __drizzle_migrations 和从库里枚举到的非标准 u_* 名不符合方言命名规则，只对表名另做转义。
  const quoted = '"' + name.replaceAll('"', '""') + '"';
  return schema === undefined ? quoted : `${dialect.quote(schema)}.${quoted}`;
}

// 域记录数（新形状）：**每个域一张表各一项**（`unit_globals` 按 unit 分项 + 每张 `u_<unit>_<table>`），
// 这样「某一域 3 行变 0 行、另一域 0 行变 3 行」这种互换也会被判出来。旧形状那几张表马上要删，
// 它们的内容已经在搬移迁移里写进这里，不参与对账。
async function domainRowCounts(rdb: Database): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const globalRows = unitGlobals.table(rdb);
  for await (const row of globalRows.select({ unit: globalRows.unit })) {
    const key = "unit_globals:" + row.unit;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  for (const name of await rdb.objectNames()) {
    if (!name.startsWith("u_")) continue;
    counts[name] = await countOf(rdb, name);
  }
  // 合计（判据里的「各域记录数」）：删表前后必须逐项相等，这里再给一个总数便于日志与用例。
  counts.domainRows = Object.entries(counts).reduce(
    (total, [key, value]) => (key === "domainRows" ? total : total + value),
    0,
  );
  return counts;
}

// 旧表里还有行、但新形状里对应的表是空的 → 搬移没跑完（或只跑了一半）：**拒绝删表**（fail loud），
// 否则整理一次就静默丢一批域数据。这张对照表就是「删表清单里那些表在被谁读」的机器版。
const LEGACY_EXPECTS: ReadonlyArray<{ readonly legacy: string; readonly target: string }> = [
  { legacy: "t_storage_records", target: "" }, // 目标按行的 (domain, table) 算，见下方 domainRows 检查
  { legacy: "t_storage_globals", target: "unit_globals" },
  { legacy: "t_storage_units", target: "units" },
  { legacy: "t_workspaces", target: "u_workspace_workspaces" },
  { legacy: "t_workspace_sessions", target: "u_workspace_workspaces" },
  { legacy: "t_workspace_state", target: "u_workspace_workspaces" },
  { legacy: "t_schedule_tasks", target: "u_schedule_tasks" },
  { legacy: "t_session_projcache_row", target: "u_session_projcache_sessions" },
];

// 删表之前：旧表里的行必须在搬移之后找得到替身（找不到就抛错，让这条迁移回滚）。
//
// 目标行数**实时查**（`countOf`），不从 `auditCounts` 的键里取：那张表只统计会话侧与「逐域」的项
// （`unit_globals:<unit>` / `u_*` / `domainRows`），`units`、`unit_globals` 的整表行数不在里面——
// 曾经因此把「搬好了」误报成「没搬完」（真机 6.2 GB 副本上 organize 直接失败）。
async function assertLegacyMigrated(rdb: Database): Promise<void> {
  const objects = new Set(await rdb.objectNames());
  for (const { legacy, target } of LEGACY_EXPECTS) {
    if (!objects.has(legacy)) continue;
    if ((await countOf(rdb, legacy)) === 0) continue;
    // `t_storage_records` 的目标是「每行的 (domain, table) 各自的表」，用新形状的行总数代替。
    const migrated =
      target === ""
        ? ((await domainRowCounts(rdb))["domainRows"] ?? 0)
        : await countOf(rdb, target);
    if (migrated > 0) continue;
    throw new Error(
      "session-rdb: 旧表 " +
        legacy +
        " 还有行，但新形状里没有对应记录（" +
        (target === "" ? "域表全空" : target + " 空的") +
        "）：搬移没跑完，拒绝删表（这条迁移回滚、不记账）",
    );
  }
}
