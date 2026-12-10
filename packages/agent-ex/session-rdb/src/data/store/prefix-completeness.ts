// 前缀完整性的判据：**父的日志视图**要覆盖 `[0, uptoSeq]`。
//
// 为什么不能只判「父有没有桥接行」：两处曾对同一件事用了两种定义——回收/物化前的断言判「父**自己**有行」，
// 而物化取的是「父的**日志视图**」（父自己 + 它的祖先段）。两种定义在下面两种形状上会打架：
//
// - 父被截断 / 覆盖导入 / 整段重写之后，子会话的前缀少一段：读路径**不报错、只是行数变少**，下一次整理
//   会把缺口抄成子会话自己的行并删掉继承行 → **缺口永久固化**（不可恢复）。
// - 父自己有 0 行、前缀全在祖父名下（P 从 G fork 出来，P 又被回退到起点）：按「父自己有行」判会**误报悬空**，
//   整理永久失败——而同一次整理的物化本来可以把 P 补满。
//
// 所以判据统一成「父视图覆盖 [0, uptoSeq]」：`logSegmentsOf(parent)` + `logScopeCondition` 数出来的行数
// 应恰好是 `uptoSeq + 1`。不足即 `PREFIX_INCOMPLETE`（继承行**保留**：它还是唯一的证据）。
//
// 两处调用：整理里的 `materialize` 步之前、`collectOrphans` 之前（防御绕过整理的路径）。
import { E, type Database } from "@morlay/zephyr-rdb";
import { sessionInheritance } from "../entities/index.ts";
import { prefixIdentityMatches, prefixLengthOf } from "./inheritance.ts";

/** 前缀不完整的域码：整理拒绝执行（继承行保留，等人修）。 */
export const PREFIX_INCOMPLETE = "SESSION_PREFIX_INCOMPLETE";

// 继承行的一条（判据与错误信息只用这三个字段）。
export interface InheritancePrefix {
  readonly child: string;
  readonly parent: string;
  readonly uptoSeq: number;
  readonly present: number;
}

/**
 * 所有**前缀不完整**的继承（`uptoSeq >= 0` 且父视图不足 `uptoSeq + 1` 行）。
 * @param rdb - 执行面。
 * @returns 不完整的那些（空数组表示全都完整）。
 */
export async function incompletePrefixes(rdb: Database): Promise<InheritancePrefix[]> {
  const table = sessionInheritance.table(rdb);
  const broken: InheritancePrefix[] = [];
  for await (const row of table.select({
    child: table.f_session_id,
    parent: table.f_parent_session_id,
    uptoSeq: table.f_upto_seq,
    uptoEventId: table.f_upto_event_id,
  })) {
    const uptoSeq = row.uptoSeq;
    if (uptoSeq < 0) continue;
    const present = await prefixLengthOf(rdb, row.parent, uptoSeq);
    // 两道判据**同一个码**：行数不足（前缀缺了一段）与「切点那一行被换成了别的事件」（父被截断后同一 seq 重写）。
    // 后者行数完全正常，只看行数看不出来——所以还要比 `f_upto_event_id`。
    const matches = await prefixIdentityMatches(rdb, row.parent, uptoSeq, row.uptoEventId);
    if (present >= uptoSeq + 1 && matches) continue;
    broken.push({ child: row.child, parent: row.parent, uptoSeq, present });
  }
  return broken;
}

/**
 * 断言：所有继承的前缀都完整（父视图覆盖 `[0, uptoSeq]`）。
 *
 * 错误信息给的是**下一步能做什么**：继承行在这里被保留（它是唯一的证据），用户可以先把父的日志补齐
 * （或删掉那条继承行让子会话以现存前缀继续可读）。
 * @param rdb - 执行面（事务里也行）。
 * @param stage - 断言所在的步骤名（进错误信息，便于定位是物化还是回收咬的）。
 * @throws 前缀不完整时抛错（`code` 为 `PREFIX_INCOMPLETE`）。
 */
export async function assertPrefixComplete(
  rdb: Database,
  stage: "materialize" | "collect",
): Promise<void> {
  const broken = await incompletePrefixes(rdb);
  if (broken.length === 0) return;
  const first = broken[0]!;
  const error = new Error(
    "session-rdb: 拒绝" +
      (stage === "materialize" ? "物化" : "回收") +
      "——有 " +
      String(broken.length) +
      " 条继承的前缀不完整（父的日志视图不足 `upto_seq + 1` 行，例如 " +
      first.child +
      " <- " +
      first.parent +
      "：应有 " +
      String(first.uptoSeq + 1) +
      " 行、实际 " +
      String(first.present) +
      " 行）。继承行已保留；先把父的日志补齐，或删掉那条继承行让子会话以现存前缀继续可读。",
  );
  Object.assign(error, { code: PREFIX_INCOMPLETE });
  throw error;
}

/**
 * 哪些子会话的继承前缀会被「父从 `fromSequence` 起砍掉尾巴」破坏。
 *
 * 判据：继承行的 `upto_seq >= fromSequence`（它借的那一段里有行要被删）。父自己没被子会话借、
 * 或者借的区间都在切点之前，截断就是安全的。
 * @param rdb - 执行面。
 * @param parent - 被截断的父会话。
 * @param fromSequence - 截断起点（含）。
 * @returns 受影响的子会话 id（空数组表示安全）。
 */
export async function inheritedChildrenOf(
  rdb: Database,
  parent: string,
  fromSequence: number,
): Promise<string[]> {
  const table = sessionInheritance.table(rdb);
  const children: string[] = [];
  for await (const row of table.select({ child: table.f_session_id }).where(
    E.and(
      E.eq(table.f_parent_session_id, parent),
      E.gte(table.f_upto_seq, fromSequence),
    ),
  )) {
    children.push(row.child);
  }
  return children;
}