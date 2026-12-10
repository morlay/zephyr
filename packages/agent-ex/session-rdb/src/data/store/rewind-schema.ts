// rewind（就地截断）+ 软删的**数据回填**那一步：给每一条继承行盖上「切点那一行的事件 id」。
//
// 表结构不归它管：桥接表的 `f_deleted_at` 与三元唯一约束、继承表的 `f_upto_event_id` 列，都由
// `ensureSchema` 从表定义算出来——`runMigrations` 的第一件事就是结构对齐，迁移跑到这里时列一定在了。
// 这里曾经自己拼 DDL、抬 `busy_timeout`、调 `rebuildTable`：那些能力已经下沉进 `zephyr-rdb`
// （判据见 `packages/zephyr/zephyr-rdb/src/__tests__/schema-rebuild.spec.ts`），留在业务包里就是同一件事的
// 第二份实现——老库升级的形状靠「表定义怎么写」保证，不靠迁移脚本再写一遍。
//
// 幂等判据是「还有没有没盖章的继承行」（`f_upto_event_id` 为空串）：列在不在、约束几元都不再由它判。
import { E, type Database } from "@morlay/zephyr-rdb";
import { sessionEvents, sessionInheritance } from "../entities/index.ts";
import { bridgeAtSeq, prefixLengthOf } from "./inheritance.ts";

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

/**
 * 把继承行的切点事件 id 回填成真实的事件 id（幂等：都盖过章就返回 `false`）。
 *
 * 前提：结构对齐已经跑过（`ensureSchema` 补 `f_upto_event_id` / `f_deleted_at` 列）——它排在这条迁移之前，
 * 这里不补列、也不改约束。
 * @param database - 迁移事务的执行面（整段一个事务）。
 * @param options - `warn`：跳过条数的去处。
 * @returns 这次是否真的做过回填。
 */
export async function applyRewindSchema(
  database: Database,
  options: { readonly warn?: (message: string) => void } = {},
): Promise<boolean> {
  // 都盖过章就短路：不读整表、也不写任何一行（每次打开都会走到这里）。
  if (!(await hasUnstampedInheritance(database))) return false;

  // 继承行数量很小（真机 4 条），逐行读切点那一行就算了。
  const table = sessionInheritance.table(database);
  const rows: { child: string; uptoSeq: number }[] = [];
  for await (const row of table.select({ child: table.f_session_id, uptoSeq: table.f_upto_seq })) {
    rows.push({ child: row.child, uptoSeq: row.uptoSeq });
  }
  const parents = new Map<string, string>();
  for await (const row of table.select({
    child: table.f_session_id,
    parent: table.f_parent_session_id,
  })) {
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
    await table.update({ f_upto_event_id: at.fEventId }, E.eq(table.f_session_id, row.child));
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
  return true;
}
