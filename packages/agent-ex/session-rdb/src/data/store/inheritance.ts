// 继承（`t_session_inheritance`）：谁是父、前缀到哪一行为止，以及**读路径的段拼接**。
//
// fork 不再把前缀的事件行复制给子会话（`t_session_events` 只有切点之后的行），所以「一个会话的日志」
// 由若干段拼成：父段 `[0, upto_seq]` + 自己的段 `[upto_seq + 1, …]`。多级 fork 沿继承链展开，
// `visited` 防环。表的引用只在本文件与写路径里（`data/store/` 是表名的唯一 home）。
import { countIf, E, type Condition, type Database, type Operand } from "@morlay/zephyr-rdb";
import { sessionEvents, sessionInheritance, sessions } from "../entities/index.ts";

/** 派生动作的种类：`fork`（分叉）/ `edit`（撤回并编辑）/ `retry`（重试）。 */
export type InheritanceMode = "fork" | "edit" | "retry";

/** 一条继承行：子会话从父会话的 `[0, uptoSeq]` 开始，语义边界是 `uptoTurn`。 */
export interface InheritanceRow {
  readonly sessionId: string;
  readonly parentSessionId: string;
  readonly uptoTurn: number;
  readonly uptoSeq: number;
  /** 切点那一行的**事件 id**（老库里是空串：退回只比 seq，见 `prefixMatches`）。 */
  readonly uptoEventId: string;
  readonly mode: InheritanceMode;
  readonly createdAt: number;
}

/**
 * 日志的一段：这个会话在 `[fromSeq, toSeq]` 里的行归它（`toSeq` 为 null 表示到它的尾部）。
 * 段之间按 seq 天然不重叠、且已按 seq 升序（父段在前的顺序）。
 */
// 存下来的派生动作只有三种：认不出来的值 fail loud（它只给人看，但静默改写会让审计读错）。
function modeOf(value: string): InheritanceMode {
  if (value === "fork" || value === "edit" || value === "retry") return value;
  throw new Error(`session-rdb: 继承行的派生动作不是 fork / edit / retry（${value}）`);
}

export interface LogSegment {
  readonly sessionId: string;
  readonly fromSeq: number;
  readonly toSeq: number | null;
}

/**
 * 一个会话的继承行（没有继承时 undefined）。
 * @param rdb - 执行面。
 * @param id - 子会话 id。
 * @returns 继承行。
 */
export async function readInheritance(
  rdb: Database,
  id: string,
): Promise<InheritanceRow | undefined> {
  const table = sessionInheritance.table(rdb);
  for await (const row of table
    .select({
      parentSessionId: table.f_parent_session_id,
      uptoTurn: table.f_upto_turn,
      uptoSeq: table.f_upto_seq,
      uptoEventId: table.f_upto_event_id,
      mode: table.f_mode,
      createdAt: table.f_created_at,
    })
    .where(E.eq(table.f_session_id, id))) {
    return {
      sessionId: id,
      parentSessionId: row.parentSessionId,
      uptoTurn: row.uptoTurn,
      uptoSeq: row.uptoSeq,
      uptoEventId: row.uptoEventId,
      mode: modeOf(row.mode),
      createdAt: Number(row.createdAt),
    };
  }
  return undefined;
}

/**
 * 写一条继承行（fork 的事务里调；一个子会话只有一条）。
 * @param rdb - 事务作用域的执行面。
 * @param row - 继承行。
 */
export async function writeInheritance(rdb: Database, row: InheritanceRow): Promise<void> {
  const table = sessionInheritance.table(rdb);
  await table.upsert(
    {
      f_session_id: row.sessionId,
      f_parent_session_id: row.parentSessionId,
      f_upto_turn: row.uptoTurn,
      f_upto_seq: row.uptoSeq,
      f_upto_event_id: row.uptoEventId,
      f_mode: row.mode,
      f_created_at: row.createdAt,
    },
    ["f_session_id"],
  );
}

/**
 * 删掉一个会话的继承行（删除会话 / 整段重写：前缀被物化回自己的行）。
 * @param rdb - 事务作用域的执行面。
 * @param id - 子会话 id。
 */
export async function deleteInheritance(rdb: Database, id: string): Promise<void> {
  const table = sessionInheritance.table(rdb);
  await table.delete(E.eq(table.f_session_id, id));
}

/**
 * 一个会话的日志由哪几段拼成：祖先段在前、自己的段在最后，按 seq 升序且互不重叠。
 *
 * 没有继承时就是一段 `[0, null]`（与自己整段读一致）。多级 fork 沿链展开；链上出现环（坏数据）
 * 时停在环的入口，不死循环。
 * @param rdb - 执行面。
 * @param id - 会话 id。
 * @returns 段清单。
 */
export async function logSegmentsOf(rdb: Database, id: string): Promise<readonly LogSegment[]> {
  // 先自上而下收集继承链：`chain[k]` 是深度 k 那一层「向上借到哪一行」。
  const chain: InheritanceRow[] = [];
  const visited = new Set<string>([id]);
  let current = id;
  for (;;) {
    const inheritance = await readInheritance(rdb, current);
    if (inheritance === undefined) break;
    if (visited.has(inheritance.parentSessionId)) break;
    visited.add(inheritance.parentSessionId);
    chain.push(inheritance);
    current = inheritance.parentSessionId;
  }
  // 再自祖先向自己建段：深度 d 的会话占「自己那一层起点」到「上一层给的边界」，
  // 顺序就是 seq 升序（父段在前）——读路径按这个顺序拼，不需要再排。
  const segments: LogSegment[] = [];
  for (let depth = chain.length; depth >= 0; depth -= 1) {
    const sessionId = depth === 0 ? id : chain[depth - 1]!.parentSessionId;
    const own = chain[depth];
    const fromSeq = own === undefined ? 0 : own.uptoSeq + 1;
    const toSeq = depth === 0 ? null : chain[depth - 1]!.uptoSeq;
    // 边界打架（`upto_seq` 比上一层还大）时这段是空的：不给读路径一段会读出越界行的区间。
    if (toSeq !== null && fromSeq > toSeq) continue;
    segments.push({ sessionId, fromSeq, toSeq });
  }
  return segments;
}

/**
 * 一个会话的「日志视图」条件：这些桥接行属于它的日志（父段 + 自己的段）。
 *
 * **段 → SQL 条件的唯一 translation**：读模型（窗口读）与派生统计（`rebuild(id)` 含继承前缀）都从这里拿。
 * 窗口 `fromSeq` 含、`toSeq` 不含（与 `SessionHandle.read` 同一口径）。
 * @param segments - `logSegmentsOf` 的段（按 seq 升序）。
 * @param links - 桥接行的列引用（会话 id / seq）。
 * @param bounds - 可选的 seq 窗口。
 * @returns 进 WHERE 的条件。
 */
export function logScopeCondition(
  segments: readonly LogSegment[],
  links: { readonly session: Operand; readonly seq: Operand; readonly deletedAt: Operand },
  bounds: { readonly fromSeq?: number; readonly toSeq?: number } = {},
): Condition {
  return E.or(
    ...segments.map((segment) => {
      const low =
        bounds.fromSeq === undefined ? segment.fromSeq : Math.max(bounds.fromSeq, segment.fromSeq);
      const high =
        bounds.toSeq === undefined
          ? segment.toSeq
          : segment.toSeq === null
            ? bounds.toSeq - 1
            : Math.min(bounds.toSeq - 1, segment.toSeq);
      // 段与窗口不重叠：恒假的分支不写进 WHERE（省一次扫，也不影响结果）。
      if (high !== null && low > high) return E.never();
      return E.and(
        E.eq(links.session, segment.sessionId),
        // 软删行不属于任何日志视图（rewind 截断掉的那些）。条件只写在这一个 translation 里，读模型与派生统计都跟着走。
        E.eq(links.deletedAt, 0),
        E.gte(links.seq, low),
        high === null ? E.always() : E.lte(links.seq, high),
      );
    }),
  );
}

/**
 * 某个 seq 上的桥接行（沿着段找它的主人）：fork 的锚点、torn 尾巴的复位用它。
 * @param rdb - 执行面。
 * @param id - 会话 id。
 * @param seq - 事件序号。
 * @returns 那一行的 event id 与 seq；这个 seq 不属于它的日志时 undefined。
 */
export async function bridgeAtSeq(
  rdb: Database,
  id: string,
  seq: number,
): Promise<{ fEventId: string; fSequence: number } | undefined> {
  if (seq < 0) return undefined;
  const owner = (await logSegmentsOf(rdb, id)).find(
    (segment) => seq >= segment.fromSeq && (segment.toSeq === null || seq <= segment.toSeq),
  );
  if (owner === undefined) return undefined;
  const links = sessionEvents.table(rdb);
  for await (const row of links
    .select({ fEventId: links.f_event_id, fSequence: links.f_sequence })
    .where(
      E.and(
        E.eq(links.f_session_id, owner.sessionId),
        E.eq(links.f_sequence, seq),
        // 软删行不算这个 seq 上的那一行（rewind 之后同一 seq 可能只剩软删行）。
        E.eq(links.f_deleted_at, 0),
      ),
    )
    .limit(1)) {
    return { fEventId: row.fEventId, fSequence: row.fSequence };
  }
  return undefined;
}
/**
 * 继承行的**身份**对不对：父在 `uptoSeq` 上的那一行，还是当初借的那条事件吗。
 *
 * 为什么必须比事件 id：只比 seq 的话，父被截断后从同一 seq 重新写，子会话借的前缀会静默换成别的内容——
 * 读得出来、看起来正常，行数判据看不出这种替换。
 * 老库的 `uptoEventId` 是空串（回填失败 / 迁移前）：退回只比 seq，并 warn 一次（不是长期形态）。
 * @param rdb - 执行面。
 * @param parent - 父会话 id。
 * @param uptoSeq - 继承到的 seq（含）。
 * @param uptoEventId - 继承行上记的事件 id。
 * @returns 身份一致为 `true`；切点那一行读不到也是 `false`。
 */
export async function prefixIdentityMatches(
  rdb: Database,
  parent: string,
  uptoSeq: number,
  uptoEventId: string,
  warn?: (message: string) => void,
): Promise<boolean> {
  if (uptoSeq < 0) return true;
  const at = await bridgeAtSeq(rdb, parent, uptoSeq);
  if (at === undefined) return false;
  if (uptoEventId === "") {
    // 老库的兜底：没有事件 id 可比，只能看 seq。回填迁移失败时才会走到这里。
    warn?.("session-rdb: 继承行没有 upto_event_id，前缀校验退回只比 seq");
    return true;
  }
  return at.fEventId === uptoEventId;
}

/**
 * 一条继承的前缀现在有多少行：按**父的日志视图**数（父自己 + 它的祖先段），不是按父自己的桥接行数。
 *
 * 为什么按视图：fork 的 fork 里父的前缀在祖父名下；只数父自己的行会把「完整」误判成「缺」。
 * @param rdb - 执行面。
 * @param parent - 父会话 id。
 * @param uptoSeq - 继承到的 seq（含）。
 * @returns `[0, uptoSeq]` 里实际有多少行。
 */
export async function prefixLengthOf(
  rdb: Database,
  parent: string,
  uptoSeq: number,
): Promise<number> {
  if (uptoSeq < 0) return 0;
  const links = sessionEvents.table(rdb);
  const scope = logScopeCondition(
    await logSegmentsOf(rdb, parent),
    { session: links.f_session_id, seq: links.f_sequence, deletedAt: links.f_deleted_at },
    { toSeq: uptoSeq + 1 },
  );
  let total = 0;
  for await (const row of links.select({ n: countIf(scope) }).where(scope)) {
    total += row.n;
  }
  return total;
}

// 每批复制多少条桥接行：一条前缀可能几万行，分批既省内存也让日志能报进度。
const COPY_BATCH = 1000;

/**
 * 物化一条继承：把父的 `[0, upto_seq]` 前缀复制成**子会话自己的**桥接行，然后删掉这条继承行。
 *
 * 语义是「子会话从此自己拥有整段前缀」：事件行一份都不复制（`f_event_id` 指同一行），只复制桥接行。
 * 父的桥接行**不在这里删**——删除路径已经不删它们了，多级链（A→B→C）里 B 的前缀还要靠 A 的行，
 * 顺手删会互相踩；收父行留给整理里单独的一步（`pruneBridgeRows`）。
 *
 * 幂等：复制用 `INSERT … ON CONFLICT DO NOTHING`（子会话已有的行不重复写），继承行删掉之后重跑是
 * 空操作（`readInheritance` 返回 undefined 直接交回 `false`）——整理里「物化 i/N」可以安全重跑。
 * @param rdb - 事务作用域的执行面。
 * @param child - 子会话 id。
 * @returns 这次是否真的物化了（没有继承行 = `false`）。不复述行数：前缀长度由 `uptoSeq` 决定，
 *   而父行缺失时那个数会夸大——调用方要的是「做没做过」，不是「抄了几行」。
 */
export async function materializePrefix(rdb: Database, child: string): Promise<boolean> {
  const inheritance = await readInheritance(rdb, child);
  if (inheritance === undefined) return false;
  const parent = inheritance.parentSessionId;
  const uptoSeq = inheritance.uptoSeq;
  // **动手之前先判前缀完整**：不足时物化只会把缺口抄成子会话自己的行、再删掉继承行——那是把唯一能恢复的
  // 证据吃掉（缺口永久固化）。判据与回收前那条断言同一个（父的日志视图覆盖 `[0, uptoSeq]`）。
  if (uptoSeq >= 0 && (await prefixLengthOf(rdb, parent, uptoSeq)) < uptoSeq + 1) return false;
  const links = sessionEvents.table(rdb);
  if (uptoSeq >= 0) {
    // **按父的日志视图取行**，不是按父自己的桥接行：fork 的 fork 里父的前缀在祖父名下
    // （真机 `24de977f` ← `e5190a02` ← `9f622d14`：父只有尾巴两行，按自己的行取会一条前缀都抄不到，
    // 紧接着删继承行 → 子会话的日志从 3565 行掉到 2 行，不可恢复）。
    //
    // 段 → 条件的翻译只有 `logScopeCondition` 一处（与读模型、派生统计同一份）：窗口 `toSeq` 不含，
    // 所以传 `uptoSeq + 1`。物化顺序因此无关——父物化前后是同一个 seq 集合，结果逐条相同。
    //
    // 先读后写（而不是 `INSERT … SELECT`）：`INSERT … SELECT` 的列只能是列引用，塞不进常量会话 id；
    // 分批 `insertMany` 同样吃 `ON CONFLICT DO NOTHING`，语义一致，也不必在 SQL 里重复段→条件那段翻译。
    // 游标按 seq 前进（不用 OFFSET）：前缀可能是几万行，`OFFSET` 会越翻越慢。
    let cursor = -1;
    for (;;) {
      const rows: { f_event_id: string; f_sequence: number; f_surface_op: string | null }[] = [];
      const pageScope = logScopeCondition(
        await logSegmentsOf(rdb, parent),
        { session: links.f_session_id, seq: links.f_sequence, deletedAt: links.f_deleted_at },
        { fromSeq: cursor + 1, toSeq: uptoSeq + 1 },
      );
      for await (const row of links
        .select({
          f_event_id: links.f_event_id,
          f_sequence: links.f_sequence,
          f_surface_op: links.f_surface_op,
        })
        .where(pageScope)
        .orderBy(links.f_sequence)
        .limit(COPY_BATCH)) {
        rows.push(row);
      }
      if (rows.length === 0) break;
      await links.insertMany(
        rows.map((row) => ({ f_session_id: child, ...row })),
        // 冲突键是**三元**唯一约束（软删形态）：物化出来的行一律是活行（`f_deleted_at = 0`）。
        { conflict: ["f_session_id", "f_sequence", "f_deleted_at"] },
      );
      cursor = rows[rows.length - 1]!.f_sequence;
      if (rows.length < COPY_BATCH) break;
    }
  }
  // 前缀现在归子会话自己了：那条长期关联到此为止（读路径退回单段，更快）。
  await deleteInheritance(rdb, child);
  return true;
}

/**
 * 收桥接行：删「没有会话行、也没有继承行引用」的那些（物化之后的清理步）。
 *
 * 判据就是两条 `NOT IN`：会话行没了（用户删过）、也没有任何继承行还指着它——这时它的桥接行再没有
 * 读者。物化之后继承表基本空了，所以这一步就是「按会话行收」。
 * @param rdb - 事务作用域的执行面。
 * @returns 删掉的桥接行数。
 */
/**
 * 收桥接行的**一批**：按 `f_session_id` 升序取前 `batchSize` 个「没有会话行、也没有继承行引用」的会话，
 * 删掉它们名下的桥接行。
 *
 * 为什么按会话分批而不是一条大 DELETE：一条大 DELETE 在百万行上是**一个**长事务（中途断掉全回滚，
 * 且用户看不到进展）。按会话分批之后每批一个事务、游标是会话 id——断了就从下一个会话续。
 * 幂等：判据（没有会话行、没有继承行引用）本身不会因为「删过一批」而改变语义，重跑是 no-op。
 * @param rdb - 事务作用域的执行面（一批一个事务）。
 * @param options - `after`：上一批处理到的会话 id（不含）；`batchSize`：这一批最多几个会话。
 * @returns 这一批删掉的桥接行数与游标（没有下一批时 `cursor` 是 `undefined`）。
 */
export async function pruneBridgeRowsBatch(
  rdb: Database,
  options: { readonly after?: string; readonly batchSize: number },
): Promise<{
  readonly removed: number;
  readonly cursor: string | undefined;
  readonly sessions: number;
}> {
  const links = sessionEvents.table(rdb);
  const sessionRows = sessions.table(rdb);
  const inheritance = sessionInheritance.table(rdb);
  const orphans = links
    .select({ id: links.f_session_id })
    .where(
      E.and(
        E.notInSubquery(
          links.f_session_id,
          sessionRows.select({ id: sessionRows.f_session_id }).toFragment(),
        ),
        E.notInSubquery(
          links.f_session_id,
          inheritance.select({ id: inheritance.f_parent_session_id }).toFragment(),
        ),
        options.after === undefined ? E.always() : E.gt(links.f_session_id, options.after),
      ),
    )
    .groupBy(links.f_session_id)
    .orderBy(links.f_session_id)
    .limit(options.batchSize)
    .toFragment();
  const ids: string[] = [];
  for await (const row of rdb.iterate<{ id: string }>(orphans)) ids.push(row.id);
  if (ids.length === 0) return { removed: 0, cursor: undefined, sessions: 0 };
  const rows = await links.delete(E.inList(links.f_session_id, ids), ["f_event_id"]);
  return { removed: rows.length, cursor: ids[ids.length - 1], sessions: ids.length };
}

export async function pruneBridgeRows(rdb: Database): Promise<number> {
  const links = sessionEvents.table(rdb);
  const sessionRows = sessions.table(rdb);
  const inheritance = sessionInheritance.table(rdb);
  const removed = await links.delete(
    E.and(
      E.notInSubquery(
        links.f_session_id,
        sessionRows.select({ id: sessionRows.f_session_id }).toFragment(),
      ),
      E.notInSubquery(
        links.f_session_id,
        inheritance.select({ id: inheritance.f_parent_session_id }).toFragment(),
      ),
    ),
    ["f_event_id"],
  );
  return removed.length;
}
