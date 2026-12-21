// 一次编辑动作在**日志上**要做的事：保留到哪一条、把哪些事件写回保留前缀之后、要不要补闭合。
//
// 纯函数：日志进，切点与后缀事件出。不碰库、不碰 agent、不碰网络——所以切点只有这一处实现，
// 加一个动作（重试 / 撤回）时不必再写一遍边界。语义的唯一来源：
// `.agents/designs/20261210-编辑动作的切点与重放.md`；词义见 `.agents/GLOSSARY.md`（切点 / 重放范围 / 闭合）。
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { SessionStoreError, type ReplayRangeEvent } from "@morlay/session-rdb/contract";
import { rewindKeepLength } from "./balance.ts";

/** 写回保留前缀之后的一条事件（`seq` 由写口按 `keptLength` 重新编号）。 */
export type SeedEvent = ReplayRangeEvent;

/**
 * 一次编辑动作在日志上要做的事。
 * 不变量：`suffix` 里若含 `turn/end`（`interrupted`），它的 `turn` 等于保留前缀里最后一个 `turn/start` 的 `turn`；
 * `atSeq` 落在 `[0, head + 1]`。
 */
export interface EditCut {
  /** 保留 `[0, atSeq)`。 */
  readonly atSeq: number;
  /** 目标消息自身的 seq（诊断与断言用）。 */
  readonly targetSeq: number;
  /** 写回保留前缀之后的事件，按原序。 */
  readonly suffix: readonly SeedEvent[];
}

// 轮结构：随被撤的那一轮一起丢。
const TURN_STRUCTURE_EVENT_TYPES: ReadonlySet<string> = new Set([
  "turn/start",
  "turn/end",
  "step/start",
  "step/end",
]);

// 投递状态：入队 / 领取 / 取消（`agent/inbox/*`）。它们说的是「这条输入走到哪了」，不是上下文事实——
// 写回一条入队事件等于把已经投递过的输入**复活**：队列里凭空多一条，下一轮被领走，同一条用户消息就
// 被重发多次（真机上就是这么出现的）。所以它和轮正文一起丢。
const INBOX_EVENT_PREFIX = "agent/inbox/";

// 压缩事务的四件套：整组一起重编号；引用不可解析时整组丢（半截事务的 seq 引用没法重算）。
const COMPACTION_TRANSACTION_EVENT_TYPES: ReadonlySet<string> = new Set([
  "compaction/start",
  "compaction/summary",
  "compaction/end",
]);

// 一段压缩事务：开标记、摘要（计量）、替换消息（checkpoint）、收标记。
interface CompactionTransaction {
  readonly start: SessionEvent;
  readonly summary?: SessionEvent;
  readonly checkpoint?: SessionEvent;
  readonly end: SessionEvent;
}

// 重放候选的一格：普通事件一条，压缩事务整组（要挪位置时整组一起挪）。
type Unit =
  | { readonly kind: "event"; readonly event: SessionEvent }
  | { readonly kind: "transaction"; readonly transaction: CompactionTransaction };

/**
 * 从日志算出一次「撤回这条消息」的切点、重放范围与闭合。
 *
 * 切点按目标在本轮里的位置分四种（见 `.agents/designs/20261210-编辑动作的切点与重放.md` 的「行为与边界」1）：
 * 本轮第一条用户消息退到前一轮 `turn/end` 之后（首轮为 0），轮内第二条及以后退到该消息自身，
 * 轮外消息同样退到自身，本轮的 `turn/start` 退到前一轮 `turn/end` 之后。
 *
 * `suffix` 是**排除法**的结果：轮结构与轮正文之外的事件按原序写回，上游将来新增的事件类型默认在内。
 * 压缩事务写回时重算自身事务内的 seq 引用：编号按「后缀从 `atSeq` 起连续」算，与写口从 `keptLength` 起的编号同一口径。
 * 配置（`request/header`）另有一条兜底：保留前缀与重放区间都没有 header 时补写被撤那段里的第一份
 * ——重放区间止于目标消息，而 header 落在它之后，首轮撤回原本会把整段日志的唯一一份配置删掉。
 * **目标有两种形态**：一条人发的 `user/message`（正常路径），或**本轮的 `turn/start`**——后者出现在
 * 「本轮输入已提交（`agent/inbox/spliced`）但还没写出 `user/message`」的情况（turn 在 step 之前就结束了，
 * 例如工作目录不存在这类准入失败）。上游界面把这种已提交的输入也投影成用户消息，锚点报的是 `turn/start` 的 seq。
 * 它等价于「本轮第一条用户消息」：切点走轮首规则，那条 inbox 事件因此落在重放区间里被丢掉，
 * 重试时不会被复活成第二条待发输入。
 * @param events - 整段日志（含继承前缀），按 seq 升序。
 * @param targetSeq - 目标消息自身的 `seq`（`MessageNode.seq`），或本轮 `turn/start` 的 seq。
 * @returns 保留到哪一条、目标是谁、要写回什么。
 * @throws `SESSION_EDIT_TARGET_NOT_FOUND`：目标既不是人发的 `user/message`，也不是本轮的 `turn/start`。
 */
export function cutOf(events: readonly SessionEvent[], targetSeq: number): EditCut {
  const target = events.find((event) => event.seq === targetSeq);
  if (target === undefined || !isCutAnchor(target)) {
    throw new SessionStoreError(
      "SESSION_EDIT_TARGET_NOT_FOUND",
      "event " +
        String(targetSeq) +
        " is not a user message this action can cut at (" +
        (target === undefined ? "no such event" : "type " + target.type) +
        "; nearby " +
        events
          .filter((event) => Math.abs(event.seq - targetSeq) <= 2)
          .map((event) => String(event.seq) + ":" + event.type)
          .join(",") +
        ")",
    );
  }

  // 非 `user/message` 的锚点（`turn/start` / 入队输入）一律按**本轮轮首**算：退到该轮 `turn/start` 之前最近的
  // `turn/end` 之后。于是本轮那条入队输入落在重放区间里、按排除法丢掉——保留它等于让重试把同一条输入再投一次。
  const turnStart =
    target.type === "user/message" ? undefined : turnStartAtOrAfter(events, targetSeq);
  const atSeq = balancedAtSeqOf(
    events,
    turnStart === undefined && target.type !== "user/message"
      ? targetSeq
      : turnStart === undefined
        ? rawAtSeqOf(events, targetSeq)
        : lastTurnEndBefore(events, turnStart),
  );
  const replayed = replayRangeOf(events, atSeq, targetSeq);
  const suffix: readonly SeedEvent[] = [
    ...replayed,
    ...configOf(events, atSeq, replayed),
    ...closerOf(events, atSeq),
  ];
  return { atSeq, targetSeq, suffix };
}

// 配平：写口对**保留前缀的尾部**（从切点往回扫到最近一个 `turn/end`，含）跑的就是
// `endpoint/balance.ts` 的 `rewindKeepLength`（悬空的 `step/start` 一并丢掉）。这里先算一遍，
// 于是 `atSeq` 与写口返回的 `keptLength` 是同一个数——后缀的编号起点与压缩事务的引用都压在它上面。
function balancedAtSeqOf(events: readonly SessionEvent[], rawAtSeq: number): number {
  const types: string[] = [];
  for (const event of events) {
    if (event.seq >= rawAtSeq) break;
    types.push(event.type);
  }
  // 窗口起点：从切点往回扫，扫到最近一个 `turn/end`（含）或前缀开头。
  let from = types.length;
  while (from > 0) {
    from -= 1;
    if (types[from] === "turn/end") break;
  }
  return rewindKeepLength(types.slice(from), rawAtSeq);
}

// 原始切点：目标是本轮第一条用户消息就退到前一轮 `turn/end` 之后（首轮为 0），否则退到它自己。
function rawAtSeqOf(events: readonly SessionEvent[], targetSeq: number): number {
  const turn = openTurnOf(events, targetSeq);
  // 轮外消息落不进任何轮：退「轮首」会连它之前的已落定内容一起删，所以退到它自身（此时重放区间为空）。
  if (turn === undefined) return targetSeq;
  // 轮内第二条及以后：同轮里已经有别人发的用户消息——只撤这一条，前面那条与它产出的回复都留着。
  const earlier = events.some(
    (event) => event.seq > turn && event.seq < targetSeq && isHumanUserMessage(event),
  );
  if (earlier) return targetSeq;
  return lastTurnEndBefore(events, turn);
}

// 目标所在那一轮的 `turn/start`：在目标之前、还没被同 turn 的 `turn/end` 收掉。轮外消息给 `undefined`。
function openTurnOf(events: readonly SessionEvent[], targetSeq: number): number | undefined {
  let open: number | undefined;
  for (const event of events) {
    if (event.seq >= targetSeq) break;
    if (event.type === "turn/start") {
      open = event.seq;
      continue;
    }
    if (event.type === "turn/end") open = undefined;
  }
  return open;
}

// 这一轮之前最后一个 `turn/end` 之后（没有就是 0）：保留段因此天然闭合。
function lastTurnEndBefore(events: readonly SessionEvent[], turnStartSeq: number): number {
  let cut = 0;
  for (const event of events) {
    if (event.seq >= turnStartSeq) break;
    if (event.type === "turn/end") cut = event.seq + 1;
  }
  return cut;
}

// 配置不随轮丢：`request/header` 说的是「这一轮跑在哪套配置上」，不是轮正文，而它落在**用户消息之后**
// （上游在准入之后才组装并记快照）。于是轮首撤回切到 0 时它不在重放区间 `[atSeq, target)` 里，被连带删掉，
// 日志从此没有 header。上游 agent-loop 的**活实例**仍按私有标记 `requestHeaderLogged` 认为「本实例记过
// header」，下一步拿 `session.requestHeader()` 去取配置——折出来是 `undefined`，在 `requestProposal`
// 里炸成 `Cannot read properties of undefined (reading 'adapterDefaults')`：重放那一轮失败，**之后每一轮**
// 也失败（同一个实例的标记还是 true），只有重启进程（新实例以 `resume` 重新记一份）才恢复。
// 所以配置必须在写回里留一份：保留前缀与重放区间都没有 header 时，写回被撤那段里的第一份
// （= 被撤那一轮开始时用的配置）。有它之后，重放的一轮走的是与撤回前同一套配置。
function configOf(
  events: readonly SessionEvent[],
  atSeq: number,
  replayed: readonly SeedEvent[],
): readonly SeedEvent[] {
  for (const event of events) {
    if (event.seq >= atSeq) break;
    if (event.type === "request/header") return [];
  }
  if (replayed.some((event) => event.type === "request/header")) return [];
  const first = events.find((event) => event.seq >= atSeq && event.type === "request/header");
  return first === undefined ? [] : [seedOfEvent(first)];
}

// 闭合：保留前缀尾部停在未闭合轮上时补一条 `turn/end(interrupted)`——孤儿 `turn/start` 会被上游
// 读成「有轮正在跑」（plan-mode / present / 空白会话判据都读它），所以它必须与截断同一个动作里落定。
function closerOf(events: readonly SessionEvent[], atSeq: number): readonly SeedEvent[] {
  let turn: number | undefined;
  for (const event of events) {
    if (event.seq >= atSeq) break;
    if (event.type === "turn/start") turn = event.data.turn;
    else if (event.type === "turn/end") turn = undefined;
  }
  if (turn === undefined) return [];
  return [{ type: "turn/end", data: { turn, reason: { kind: "interrupted" } } }];
}

// 重放范围：排除法的结果。轮结构与轮正文之外的事件按原序写回（上游新增的事件类型默认在内）。
// 压缩事务整组写回并重算自身事务内的 seq 引用：它的 seq 变了，引用还是旧的界面上就读不出压缩节点。
function replayRangeOf(
  events: readonly SessionEvent[],
  atSeq: number,
  targetSeq: number,
): readonly SeedEvent[] {
  // 事务整组丢时后面的位置会挪，而「能不能重编号」又取决于位置：迭代到不再丢为止（只减不增）。
  let units = unitsOf(events, atSeq, targetSeq);
  for (;;) {
    const placed = placeOf(units, atSeq);
    const kept = units.filter(
      (unit) => unit.kind === "event" || isResolvable(unit.transaction, placed, atSeq),
    );
    if (kept.length === units.length) return kept.flatMap((unit) => seedsOf(unit, placed));
    units = kept;
  }
}

// 区间 [atSeq, targetSeq) 里的重放候选：普通事件一条一格，压缩事务整组一格。
function unitsOf(
  events: readonly SessionEvent[],
  atSeq: number,
  targetSeq: number,
): readonly Unit[] {
  const units: Unit[] = [];
  let open: { start: SessionEvent; summary?: SessionEvent; checkpoint?: SessionEvent } | undefined;
  for (const event of events) {
    if (event.seq < atSeq || event.seq >= targetSeq) continue;
    const type: string = event.type;
    if (open !== undefined) {
      if (type === "compaction/summary") {
        open.summary = event;
        continue;
      }
      if (isCompactionCheckpoint(event)) {
        open.checkpoint = event;
        continue;
      }
      if (type === "compaction/end") {
        units.push({ kind: "transaction", transaction: { ...open, end: event } });
        open = undefined;
        continue;
      }
      // 事务里混进了别的形状：这一组不成立（半截事务的引用没法重算），按普通事件继续。
      open = undefined;
    }
    if (type === "compaction/start") {
      open = { start: event };
      continue;
    }
    if (COMPACTION_TRANSACTION_EVENT_TYPES.has(type)) continue;
    if (TURN_STRUCTURE_EVENT_TYPES.has(type) || isTurnBodyEvent(event)) continue;
    if (type.startsWith(INBOX_EVENT_PREFIX)) continue;
    units.push({ kind: "event", event });
  }
  // 区间尽头还没 `compaction/end` 的事务不写回：它没在这段区间里完成，收尾属于被撤掉的那一段。
  return units;
}

// 每条要写回的事件落在哪个新 seq 上（= `atSeq` + 已写回的条数）：压缩事务的引用靠它重算。
function placeOf(units: readonly Unit[], atSeq: number): ReadonlyMap<number, number> {
  const placed = new Map<number, number>();
  let next = atSeq;
  for (const unit of units) {
    for (const event of membersOf(unit)) {
      placed.set(event.seq, next);
      next += 1;
    }
  }
  return placed;
}

function membersOf(unit: Unit): readonly SessionEvent[] {
  if (unit.kind === "event") return [unit.event];
  const { start, summary, checkpoint, end } = unit.transaction;
  return [
    start,
    ...(summary === undefined ? [] : [summary]),
    ...(checkpoint === undefined ? [] : [checkpoint]),
    end,
  ];
}

// 事务能不能写回：替换范围与影子序号都要落在「保留前缀（seq 不变）」或「这一次写回的事件」上。
// 指向被撤掉的轮正文的压缩重建不出替换范围——那一段已经截掉了，写回去等于引用不存在的事件。
function isResolvable(
  transaction: CompactionTransaction,
  placed: ReadonlyMap<number, number>,
  atSeq: number,
): boolean {
  const range =
    transaction.checkpoint === undefined ? undefined : replaceRangeOf(transaction.checkpoint);
  if (range === undefined) return false;
  const shadowed = shadowedSeqsOf(transaction.summary);
  return [range.start, range.end, ...shadowed].every((seq) => seq < atSeq || placed.has(seq));
}

function seedsOf(unit: Unit, placed: ReadonlyMap<number, number>): readonly SeedEvent[] {
  if (unit.kind === "event") return [seedOfEvent(unit.event)];
  const { start, summary, checkpoint, end } = unit.transaction;
  const range = checkpoint === undefined ? undefined : replaceRangeOf(checkpoint);
  const startSeq = placed.get(start.seq);
  const summarySeq = summary === undefined ? undefined : placed.get(summary.seq);
  if (checkpoint === undefined || range === undefined || startSeq === undefined) return [];
  const resolved = {
    start: placed.get(range.start) ?? range.start,
    end: placed.get(range.end) ?? range.end,
  };
  const shadowed = shadowedSeqsOf(summary).map((seq) => placed.get(seq) ?? seq);
  return [
    standaloneSeed(start),
    ...(summary === undefined || summarySeq === undefined
      ? []
      : [meteredSeed(summary, resolved, shadowed)]),
    checkpointSeed(checkpoint, resolved, [
      startSeq,
      ...(summarySeq === undefined ? [] : [summarySeq]),
      ...shadowed,
    ]),
    standaloneSeed(end),
  ];
}

function seedOfEvent(event: SessionEvent): SeedEvent {
  const { surfaceOp, sourceEventSeqs, ignorable } = event;
  return {
    type: event.type,
    data: event.data,
    // 实验插件的 `plugin:*` 记录靠这个信封被读方跳过：丢了它，写回去的日志上游校验直接拒。
    ...(ignorable === true ? { ignorable: true } : {}),
    ...(surfaceOp === undefined ? {} : { surfaceOp }),
    ...(sourceEventSeqs === undefined ? {} : { sourceEventSeqs }),
  };
}

// 事务的开 / 收标记写回时是 **standalone**（`turn: null`）：它已经不在任何轮里了。
function standaloneSeed(event: SessionEvent): SeedEvent {
  const data = recordOf(event.data);
  return data === undefined
    ? { type: event.type, data: event.data }
    : { type: event.type, data: { ...data, turn: null } };
}

// 计量事件：影子范围与影子序号按新位置重算。
function meteredSeed(
  event: SessionEvent,
  range: { readonly start: number; readonly end: number },
  shadowed: readonly number[],
): SeedEvent {
  const data = recordOf(event.data);
  if (data === undefined) return { type: event.type, data: event.data };
  return {
    type: event.type,
    data: { ...data, shadowedRange: { ...range }, shadowedSeqs: [...shadowed] },
  };
}

// 替换消息（压缩的 checkpoint）：替换区间与来源序号按新位置重算，外加本事务自己的新序号。
function checkpointSeed(
  event: SessionEvent,
  range: { readonly start: number; readonly end: number },
  sources: readonly number[],
): SeedEvent {
  return {
    type: event.type,
    data: event.data,
    surfaceOp: { op: "replace", startSeq: range.start, endSeq: range.end },
    sourceEventSeqs: [...new Set(sources)],
  };
}

// 一条 `user/message` 是不是压缩的替换消息（上游 `isCompactCheckpointSource` 的两种信封都认）。
function isCompactionCheckpoint(event: SessionEvent): boolean {
  if (event.type !== "user/message") return false;
  if (replaceRangeOf(event) === undefined) return false;
  const source = recordOf(event.data.source);
  const kind = source?.["kind"];
  if (kind === "compact-checkpoint") return true;
  return kind === "plugin" && source?.["plugin"] === "compact";
}

function replaceRangeOf(
  event: SessionEvent,
): { readonly start: number; readonly end: number } | undefined {
  const op = recordOf(event.surfaceOp);
  if (op === undefined || op["op"] !== "replace") return undefined;
  const start = op["startSeq"];
  const end = op["endSeq"];
  if (typeof start !== "number" || typeof end !== "number") return undefined;
  return { start, end };
}

function shadowedSeqsOf(event: SessionEvent | undefined): readonly number[] {
  const shadowed = event === undefined ? undefined : recordOf(event.data)?.["shadowedSeqs"];
  return Array.isArray(shadowed)
    ? shadowed.filter((item): item is number => typeof item === "number")
    : [];
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return { ...value };
}

// 人发的用户消息（`source.kind === "user"`）：轮正文，随轮一起丢。
function isHumanUserMessage(event: SessionEvent): boolean {
  return event.type === "user/message" && event.data.source.kind === "user";
}

// 编辑锚点有三类事件：人发的 `user/message`（正常路径，按「本轮第几条」定切点）；本轮的 `turn/start`；
// 以及本轮的入队输入（`agent/inbox/spliced`，`target: next-turn`）——后两类出现在「输入已提交但这一轮还没写出
// `user/message`」的会话里（turn 在 step 之前就结束，例如准入失败）。上游界面把这类已提交的输入也投影成
// 用户消息，锚点报的是它自己那条事件的 seq（入队事件的、或 `turn/start` 的，两种都见过）。
function isCutAnchor(event: SessionEvent): boolean {
  if (isHumanUserMessage(event)) return true;
  if (event.type === "turn/start") return true;
  if (!event.type.startsWith(INBOX_EVENT_PREFIX)) return false;
  const target = recordOf(event.data)?.["target"];
  return target === "next-turn";
}

// 锚点所在那一轮的 `turn/start`：从锚点往后找第一个 `turn/start`（锚点自身是 `turn/start` 就是它），
// 遇到 `turn/end` 就说明锚点落在轮之外——那时返回 `undefined`，调用方按「退到它自身」处理。
function turnStartAtOrAfter(
  events: readonly SessionEvent[],
  targetSeq: number,
): number | undefined {
  for (const event of events) {
    if (event.seq < targetSeq) continue;
    if (event.type === "turn/start") return event.seq;
    if (event.type === "turn/end") return undefined;
  }
  return undefined;
}

// 轮正文：人发的 `user/message`、`assistant/message`、上游的工具事件族（`tool/*` 各变体都是轮内正文）。
// 三种切点下的重放区间里还碰不到轮正文（轮首区间止于本轮第一条用户消息，轮内第二条与轮外区间为空），
// 这条排除是给上游将来形状用的；能用例钉住的只有轮结构那半边。
function isTurnBodyEvent(event: SessionEvent): boolean {
  const type: string = event.type;
  if (type === "assistant/message") return true;
  if (type.startsWith("tool/")) return true;
  return isHumanUserMessage(event);
}
