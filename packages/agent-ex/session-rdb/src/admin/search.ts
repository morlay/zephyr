// 会话全文检索（`sessionSearch` 那一行）：`SessionSearch` 的 RDB 实现，替换上游 `session-search-sqlite` 那一行。
//
// 数据来源是本包自己的会话库：`sessionPersistence`（本包的 RDB 落盘）列出会话、按会话读日志，
// 语义字段从事件载荷抽取（`search-extract.ts`），匹配 / 打分 / 摘要与上游同一口径（`search-text.ts`）。
//
// **第一版不立索引**：一次查询按 scope 与筛选条件遍历会话、逐会话在内存里匹配（无独立索引文件、无新表）。
// 跨会话扫描若碰到当前宿主不支持的日志，继续检索其余会话并以 `complete: false` 收尾。
//
// 错误类经 `@morlay/dsh-session` 包根取上游那份（`SessionSearchError`，与上游消费方同一身份，
// `instanceof` 通得过）；扩展层运行期零上游 import。
import {
  SESSION_FORMAT_VERSION,
  SessionId,
  SessionSearch,
  SessionSeq,
} from "@morlay/dsh-session/contract";
import { KNOWN_SESSION_EVENT_TYPES, SessionSearchError } from "@morlay/dsh-session";
import { repairAssistantSettlement, repairRequestHeaders } from "../data/store/read-view/shape.ts";
import { validateStoredEvents } from "@morlay/dsh-session-persistence";
import { E, inList } from "@morlay/zephyr-rdb";
import { isKnownEventType } from "../data/event-shape.ts";
import { rowToEvent, rowToMeta } from "../data/store/log/rows.ts";
import type { SessionEvent, SessionHeader } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { inject, Injectable, type OnDispose } from "@morlay/zephyr";
import { recordView } from "../data/record.ts";
import { extractEventFields, type SearchField } from "./search-extract.ts";
import {
  buildExcerpt,
  cleanText,
  compileQuery,
  matchScore,
  matchText,
  type QueryTerm,
} from "./search-text.ts";

// ---- 与契约绑在一起的形状：一律按契约基类的方法签名派生，不另抄一份上游类型 ----

type Capabilities = ReturnType<SessionSearch["capabilities"]>;
type StreamQuery = Parameters<SessionSearch["stream"]>[0];
type StreamOptions = NonNullable<Parameters<SessionSearch["stream"]>[1]>;
type StreamReturn = ReturnType<SessionSearch["stream"]>;
type StreamFrame = StreamReturn extends AsyncIterable<infer Frame> ? Frame : never;
type SearchResult = Awaited<ReturnType<SessionSearch["search"]>>;
type SessionHit = SearchResult["items"][number];
type WithinQuery = Parameters<SessionSearch["searchSession"]>[0];
type WithinOptions = NonNullable<Parameters<SessionSearch["searchSession"]>[1]>;
type WithinResult = Awaited<ReturnType<SessionSearch["searchSession"]>>;
type SessionMatch = WithinResult["items"][number];
type Snapshot = Awaited<ReturnType<SessionPersistence["list"]>>[number];

/** 契约里的字段清单里、`search-extract.ts` 没有列出的那些取值（正常是 `never`）。 */
type UnlistedField = Exclude<SessionMatch["field"], SearchField>;

/**
 * 穷尽性判据（运行期不做事）：上游给 `SessionSearchField` 加取值时这里类型对不上、直接红。
 * @param _everyListed - 只在类型层成立的那个 `true`。
 */
function assertEveryFieldListed(_everyListed: UnlistedField extends never ? true : false): void {}

assertEveryFieldListed(true);

// ---- 错误 ----

/** 带码的检索失败：码取自契约错误码（上游 `SessionSearchError` 的构造参数）。 */
function searchError(
  message: string,
  code: ConstructorParameters<typeof SessionSearchError>[1],
  options?: ErrorOptions,
): SessionSearchError {
  return new SessionSearchError(message, code, options);
}

function assertNotAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw searchError("session search was cancelled", "SESSION_SEARCH_ABORTED", {
      cause: signal.reason,
    });
  }
}

function reasonOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

// ---- 能力面的固定口径（与上游默认配置一致）----

/** 一次查询允许的最大 `limit`（上游默认 100）。 */
const MAX_LIMIT = 100;

/** 省略 `limit` 时用的条数（上游默认 20）。 */
const DEFAULT_LIMIT = 20;

/** 摘要的码点上限（上游默认 160）。 */
const SNIPPET_CHARS = 160;

/** 本实现索引（可检索）的字段，按契约的规范顺序。 */
const INDEXED_FIELDS: readonly SearchField[] = [
  "title",
  "prompt",
  "response",
  "thinking",
  "tool-call",
  "tool-result",
];

/** 省略 `fields` 时检索的字段（上游默认的那一组：不主动搜 `tool-result`）。 */
const DEFAULT_FIELDS: readonly SearchField[] = [
  "title",
  "prompt",
  "response",
  "thinking",
  "tool-call",
];

/** 每个字段的相对权重（上游默认）。 */
const FIELD_WEIGHTS: Readonly<Record<SearchField, number>> = {
  title: 4,
  prompt: 3,
  response: 2,
  thinking: 1,
  "tool-call": 1.5,
  "tool-result": 0.5,
};

// ---- 校验（口径与上游 query-plan 同一份）----

interface NumberRange {
  readonly from?: number | undefined;
  readonly to?: number | undefined;
}

function validateQueryText(raw: unknown): string {
  if (typeof raw !== "string") {
    throw searchError("session-search query must be a string", "SESSION_SEARCH_INVALID_QUERY");
  }
  if (raw.includes("\0")) {
    throw searchError("session-search query must not contain NUL", "SESSION_SEARCH_INVALID_QUERY");
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    throw searchError(
      "session-search query must contain non-whitespace text",
      "SESSION_SEARCH_INVALID_QUERY",
    );
  }
  return trimmed;
}

function resolveLimit(raw: unknown): number {
  const resolved = typeof raw === "number" ? raw : raw === undefined ? DEFAULT_LIMIT : Number.NaN;
  if (!Number.isSafeInteger(resolved) || resolved < 1 || resolved > MAX_LIMIT) {
    throw searchError(
      `session-search limit must be an integer between 1 and ${MAX_LIMIT}`,
      "SESSION_SEARCH_INVALID_LIMIT",
    );
  }
  return resolved;
}

function resolveRange(label: string, range: NumberRange | undefined): NumberRange | undefined {
  if (range === undefined) return undefined;
  const { from, to } = range;
  if (from !== undefined && (!Number.isSafeInteger(from) || from < 0)) {
    throw searchError(
      `${label}.from must be a non-negative safe integer`,
      "SESSION_SEARCH_INVALID_FILTER",
    );
  }
  if (to !== undefined && (!Number.isSafeInteger(to) || to < 0)) {
    throw searchError(
      `${label}.to must be a non-negative safe integer`,
      "SESSION_SEARCH_INVALID_FILTER",
    );
  }
  return {
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
  };
}

function resolveFields(requested: readonly SearchField[] | undefined): {
  readonly searchTitle: boolean;
  readonly eventFields: readonly SearchField[];
} {
  if (requested !== undefined && requested.length === 0) {
    throw searchError("session-search fields must not be empty", "SESSION_SEARCH_INVALID_FILTER");
  }
  const source = requested ?? DEFAULT_FIELDS;
  // 未索引的字段忽略（本实现六个字段都索引，所以这一句只在契约加了字段而这里没跟上时才起作用）。
  const active = [...new Set(source)].filter((field) => INDEXED_FIELDS.includes(field));
  return {
    searchTitle: active.includes("title"),
    eventFields: active.filter((field) => field !== "title"),
  };
}

interface ResolvedQuery {
  readonly terms: readonly QueryTerm[] | undefined;
  readonly searchTitle: boolean;
  readonly eventFields: readonly SearchField[];
  readonly workspacePaths: readonly string[] | undefined;
  readonly requireCwd: boolean;
  readonly includeSessionIds: ReadonlySet<string> | undefined;
  readonly excludeSessionIds: ReadonlySet<string> | undefined;
  readonly origins: readonly (string | null)[] | undefined;
  readonly parentSessions: readonly (string | null)[] | undefined;
  readonly createdAt: NumberRange | undefined;
  readonly eventTime: NumberRange | undefined;
  readonly eventSeq: NumberRange | undefined;
  readonly limit: number;
  readonly impossible: boolean;
}

function resolveQuery(request: StreamQuery): ResolvedQuery {
  const query = validateQueryText(request.query);
  const limit = resolveLimit(request.limit);
  const { searchTitle, eventFields } = resolveFields(request.fields);
  const scope = request.scope;
  const workspacePaths = scope?.kind === "workspace" ? [...new Set(scope.paths)] : undefined;
  const includeSessionIds =
    request.includeSessionIds === undefined
      ? undefined
      : new Set(request.includeSessionIds.map(String));
  const excludeSessionIds =
    request.excludeSessionIds === undefined
      ? undefined
      : new Set(request.excludeSessionIds.map(String));
  const origins = request.origins === undefined ? undefined : [...new Set(request.origins)];
  const parentSessions =
    request.parentSessions === undefined
      ? undefined
      : [...new Set(request.parentSessions.map((id) => (id === null ? null : String(id))))];
  const createdAt = resolveRange("createdAt", request.createdAt);
  const eventTime = resolveRange("eventTime", request.eventTime);
  const eventSeq = resolveRange("eventSeq", request.eventSeq);
  // 没有可搜的字段、空集合的筛选、倒置的 createdAt 区间：一条都不可能命中（上游同判据）。
  const impossible =
    (!searchTitle && eventFields.length === 0) ||
    (workspacePaths !== undefined && workspacePaths.length === 0) ||
    (includeSessionIds !== undefined && includeSessionIds.size === 0) ||
    (origins !== undefined && origins.length === 0) ||
    (parentSessions !== undefined && parentSessions.length === 0) ||
    (createdAt?.from !== undefined && createdAt.to !== undefined && createdAt.from > createdAt.to);
  return {
    terms: compileQuery(query)?.terms,
    searchTitle,
    eventFields,
    workspacePaths,
    requireCwd: request.requireCwd === true,
    includeSessionIds,
    excludeSessionIds,
    origins,
    parentSessions,
    createdAt,
    eventTime,
    eventSeq,
    limit,
    impossible,
  };
}

interface ResolvedWithin {
  readonly sessionId: string;
  readonly terms: readonly QueryTerm[] | undefined;
  readonly searchTitle: boolean;
  readonly eventFields: readonly SearchField[];
  readonly seq: NumberRange | undefined;
  readonly time: NumberRange | undefined;
  readonly limit: number;
}

function resolveWithin(request: WithinQuery): ResolvedWithin {
  if (typeof request.sessionId !== "string" || request.sessionId.trim() === "") {
    throw searchError(
      "session-search sessionId must be a non-empty string",
      "SESSION_SEARCH_INVALID_FILTER",
    );
  }
  const query = validateQueryText(request.query);
  const limit = resolveLimit(request.limit);
  const { searchTitle, eventFields } = resolveFields(request.fields);
  return {
    sessionId: request.sessionId,
    terms: compileQuery(query)?.terms,
    searchTitle,
    eventFields,
    seq: resolveRange("seq", request.seq),
    time: resolveRange("time", request.time),
    limit,
  };
}

// ---- 检索：文档、匹配、排序、命中 ----

/** 一段可检索文本（一条事件的一个字段，或该会话的当前标题）。 */
interface Doc {
  readonly field: SearchField;
  readonly seq: number;
  readonly time: number;
  readonly text: string;
}

/** 一个会话的可检索文本：当前标题一份 + 各事件的字段文本。 */
interface SessionDocs {
  readonly title: Doc | undefined;
  readonly docs: readonly Doc[];
}

/** 一段文本的命中与它的分（已乘字段权重）。 */
interface DocMatch {
  readonly doc: Doc;
  readonly score: number;
}

/** 一个命中的会话：最好的命中，外加（可选的）最好的非标题命中。 */
interface RankedSession {
  readonly header: SessionHeader;
  readonly titleText: string | undefined;
  readonly best: DocMatch;
  readonly content: DocMatch | undefined;
}

function inRange(value: number, range: NumberRange | undefined): boolean {
  if (range === undefined) return true;
  if (range.from !== undefined && value < range.from) return false;
  if (range.to !== undefined && value > range.to) return false;
  return true;
}

function matchDoc(doc: Doc, terms: readonly QueryTerm[]): DocMatch | undefined {
  const match = matchText(doc.text, terms);
  if (match === undefined) return undefined;
  return { doc, score: matchScore(match) * FIELD_WEIGHTS[doc.field] };
}

/** 分高者好；同分取更晚的那条（上游 `better` 同判据）。 */
function better(left: DocMatch, right: DocMatch): boolean {
  return left.score > right.score || (left.score === right.score && left.doc.time > right.doc.time);
}

function pickSessionMatch(
  docs: SessionDocs,
  spec: ResolvedQuery,
): { readonly best: DocMatch; readonly content: DocMatch | undefined } | undefined {
  const terms = spec.terms;
  if (terms === undefined) return undefined;
  let best: DocMatch | undefined;
  let content: DocMatch | undefined;
  const consider = (doc: Doc): void => {
    if (!inRange(doc.time, spec.eventTime) || !inRange(doc.seq, spec.eventSeq)) return;
    const found = matchDoc(doc, terms);
    if (found === undefined) return;
    if (best === undefined || better(found, best)) best = found;
    if (doc.field !== "title" && (content === undefined || better(found, content))) content = found;
  };
  if (spec.searchTitle && docs.title !== undefined) consider(docs.title);
  for (const doc of docs.docs) {
    if (spec.eventFields.includes(doc.field)) consider(doc);
  }
  return best === undefined ? undefined : { best, content };
}

function matchesSession(spec: ResolvedQuery, header: SessionHeader): boolean {
  const cwd = header.cwd;
  if (
    spec.workspacePaths !== undefined &&
    (cwd === undefined || !spec.workspacePaths.includes(cwd))
  ) {
    return false;
  }
  if (spec.requireCwd && cwd === undefined) return false;
  const id = String(header.id);
  if (spec.includeSessionIds !== undefined && !spec.includeSessionIds.has(id)) return false;
  if (spec.excludeSessionIds !== undefined && spec.excludeSessionIds.has(id)) return false;
  if (spec.origins !== undefined && !spec.origins.includes(header.origin ?? null)) return false;
  if (spec.parentSessions !== undefined) {
    const parent = header.parentSession === undefined ? null : String(header.parentSession);
    if (!spec.parentSessions.includes(parent)) return false;
  }
  return inRange(header.createdAt, spec.createdAt);
}

function compareRanked(left: RankedSession, right: RankedSession): number {
  return (
    right.best.score - left.best.score ||
    right.best.doc.time - left.best.doc.time ||
    String(left.header.id).localeCompare(String(right.header.id))
  );
}

function hitOf(entry: RankedSession, spec: ResolvedQuery, preferContent: boolean): SessionHit {
  const chosen =
    entry.best.doc.field === "title" && preferContent && entry.content !== undefined
      ? entry.content
      : entry.best;
  const header = entry.header;
  const excerpt = buildExcerpt(chosen.doc.text, spec.terms ?? [], SNIPPET_CHARS);
  return {
    sessionId: SessionId(String(header.id)),
    ...(entry.titleText === undefined ? {} : { title: entry.titleText }),
    ...(header.cwd === undefined ? {} : { cwd: header.cwd }),
    createdAt: header.createdAt,
    ...(header.parentSession === undefined ? {} : { parentSession: header.parentSession }),
    match: {
      field: chosen.doc.field,
      seq: SessionSeq(chosen.doc.seq),
      time: chosen.doc.time,
      snippet: excerpt.snippet,
      highlights: excerpt.highlights,
    },
  };
}

/**
 * `sessionSearch` 那一行：`SessionSearch` 的 RDB 实现。
 *
 * 读的是本包自己的库（`sessionPersistence`）：列会话 → 按筛选条件筛 → 逐会话读日志、抽字段、内存匹配。
 * `complete` 恒为 `true`：读的是库里存的全部历史，没有「索引还没建完」的那部分。
 */
@Injectable()
export class SessionSearchRdb extends SessionSearch implements OnDispose {
  private readonly persistence = inject(SessionPersistence);

  private closed = false;

  onDispose(): void {
    this.closed = true;
  }

  override capabilities(): Capabilities {
    return { enabled: !this.closed, indexedFields: [...INDEXED_FIELDS], maxLimit: MAX_LIMIT };
  }

  /**
   * 跨会话（或限定工作区）检索：命中会话按分排序，先一帧 `matches`（可能没有），最后一帧 `done`。
   *
   * `options.continuation` 在上游是「别重新列一遍存储」的优化提示；本实现每次都列一遍（结果不受它的影响）。
   */
  override async *stream(
    request: StreamQuery,
    options?: StreamOptions,
  ): AsyncIterable<StreamFrame> {
    this.assertOpen();
    const signal = options?.signal;
    assertNotAborted(signal);
    const spec = resolveQuery(request);
    if (spec.terms === undefined || spec.impossible) {
      yield { type: "done", hasMore: false, complete: true };
      return;
    }
    const ranked = await this.rank(spec, options);
    assertNotAborted(signal);
    this.assertOpen();
    if (ranked.items.length > 0) yield { type: "matches", items: ranked.items };
    yield { type: "done", hasMore: ranked.hasMore, complete: ranked.complete };
  }

  /** 契约要求的收集口径：按到达顺序拼 `matches`，遇到 `done` 即止。 */
  override async search(request: StreamQuery, options?: StreamOptions): Promise<SearchResult> {
    const items: SessionHit[] = [];
    for await (const frame of this.stream(request, options)) {
      if (frame.type === "matches") items.push(...frame.items);
      else return { items, hasMore: frame.hasMore, complete: frame.complete };
    }
    throw searchError(
      "session search stream ended without a terminal done frame",
      "SESSION_SEARCH_INDEX_FAILED",
    );
  }

  override async searchSession(
    request: WithinQuery,
    options?: WithinOptions,
  ): Promise<WithinResult> {
    this.assertOpen();
    const signal = options?.signal;
    assertNotAborted(signal);
    const spec = resolveWithin(request);
    const id = SessionId(spec.sessionId);
    const snapshot = await this.snapshotOf(id, signal);
    if (snapshot === undefined) {
      throw searchError(
        `session "${spec.sessionId}" is not stored`,
        "SESSION_SEARCH_SESSION_NOT_FOUND",
      );
    }
    const header = snapshot.header;
    const head = { sessionId: id, ...(header.cwd === undefined ? {} : { cwd: header.cwd }) };
    if (spec.terms === undefined || (!spec.searchTitle && spec.eventFields.length === 0)) {
      return { ...head, items: [], hasMore: false, complete: true };
    }
    const docs = await this.sessionDocs(id, signal);
    const matched = withinMatches(docs, spec);
    assertNotAborted(signal);
    return {
      ...head,
      items: matched.slice(0, spec.limit),
      hasMore: matched.length > spec.limit,
      complete: true,
    };
  }

  private async rank(
    spec: ResolvedQuery,
    options: StreamOptions | undefined,
  ): Promise<SearchResult> {
    const signal = options?.signal;
    const snapshots = await this.snapshots(signal);
    const found: RankedSession[] = [];
    let complete = true;
    for (const snapshot of snapshots) {
      assertNotAborted(signal);
      const header = snapshot.header;
      if (!matchesSession(spec, header)) continue;
      let docs: SessionDocs;
      try {
        docs = await this.sessionDocs(header.id, signal, spec.eventFields);
      } catch (error) {
        assertNotAborted(signal);
        // 上游词表拒读没有域码，只认 load 抛出的格式错误，不吞存储故障或损坏。
        if (
          !(error instanceof SessionSearchError) ||
          error.code !== "SESSION_SEARCH_INDEX_FAILED" ||
          !(error.cause instanceof Error) ||
          error.cause.name !== "SessionFormatUnsupportedError"
        )
          throw error;
        complete = false;
        continue;
      }
      const matched = pickSessionMatch(docs, spec);
      if (matched === undefined) continue;
      found.push({
        header,
        titleText: docs.title?.text,
        best: matched.best,
        content: matched.content,
      });
    }
    found.sort(compareRanked);
    const preferContent = options?.preferContentExcerpt === true;
    return {
      items: found.slice(0, spec.limit).map((entry) => hitOf(entry, spec, preferContent)),
      hasMore: found.length > spec.limit,
      complete,
    };
  }

  /**
   * 当前格式的跨会话搜索只取参与匹配的事件体。标题也用于展示，所以始终取。
   * 保留未知类型和 request/header 的拒读判定；旧日志需要整段转换，仍由 load 处理。
   */
  private async searchEvents(
    id: SessionId,
    signal: AbortSignal | undefined,
    fields: readonly SearchField[] | undefined,
  ): Promise<readonly SessionEvent[]> {
    const store = asRdbStore(this.persistence);
    const key = String(id);
    if (fields === undefined || fields.includes("tool-result")) {
      return (await store.load(key, signal)).events;
    }
    const reads = store.readModel();
    const row = await reads.getSession(key);
    assertNotAborted(signal);
    if (row === undefined || row.fVersion !== SESSION_FORMAT_VERSION) {
      return (await store.load(key, signal)).events;
    }

    const wanted = ["session/title", "request/header"];
    if (fields.includes("prompt")) wanted.push("user/message");
    if (fields.includes("response") || fields.includes("thinking"))
      wanted.push("assistant/message");
    if (fields.includes("tool-call")) wanted.push("tool/call");
    const type = reads.columns.event.type;
    const rows = await reads.selectEventRows(
      key,
      E.or(inList(type, wanted), E.not(inList(type, [...KNOWN_SESSION_EVENT_TYPES]))),
    );
    assertNotAborted(signal);
    // 不能从稀疏的投影恢复旧形状或判断未知事件能否忽略。交回严格读路径。
    if (rows.some((event) => !isKnownEventType(event.fType))) {
      return (await store.load(key, signal)).events;
    }
    const events = rows.map(rowToEvent);
    repairAssistantSettlement(events);
    repairRequestHeaders(events);
    return validateStoredEvents(rowToMeta(row), events);
  }

  private async snapshots(signal: AbortSignal | undefined): Promise<readonly Snapshot[]> {
    try {
      return await this.persistence.list(signal === undefined ? undefined : { signal });
    } catch (cause) {
      if (cause instanceof SessionSearchError) throw cause;
      throw searchError(
        `session search could not read the session store: ${reasonOf(cause)}`,
        "SESSION_SEARCH_SOURCE_UNAVAILABLE",
        { cause },
      );
    }
  }

  private async snapshotOf(
    id: SessionId,
    signal: AbortSignal | undefined,
  ): Promise<Snapshot | undefined> {
    try {
      return await this.persistence.stat(id, signal === undefined ? undefined : { signal });
    } catch (cause) {
      if (cause instanceof SessionSearchError) throw cause;
      throw searchError(
        `session search could not read session "${String(id)}": ${reasonOf(cause)}`,
        "SESSION_SEARCH_SOURCE_UNAVAILABLE",
        { cause },
      );
    }
  }

  /**
   * 一个会话的可检索文本：最后一条 `session/title` 事件是当前标题（上游只搜当前标题那一份），
   * 其余事件按字段口径抽取。
   */
  private async sessionDocs(
    id: SessionId,
    signal: AbortSignal | undefined,
    fields?: readonly SearchField[],
  ): Promise<SessionDocs> {
    let events: readonly SessionEvent[];
    try {
      events = await this.searchEvents(id, signal, fields);
    } catch (cause) {
      if (cause instanceof SessionSearchError) throw cause;
      throw searchError(
        `session search could not read the log of session "${String(id)}": ${reasonOf(cause)}`,
        "SESSION_SEARCH_INDEX_FAILED",
        { cause },
      );
    }
    let title: Doc | undefined;
    const docs: Doc[] = [];
    for (const event of events) {
      const seq = Number(event.seq);
      if (event.type === "session/title") {
        const data = recordView(event.data);
        const raw = data?.["title"];
        const text = cleanText(typeof raw === "string" ? raw : "");
        if (text !== "") title = { field: "title", seq, time: event.time, text };
        continue;
      }
      for (const extracted of extractEventFields(event.type, event.data)) {
        docs.push({ field: extracted.field, seq, time: event.time, text: extracted.text });
      }
    }
    return { title, docs };
  }

  private assertOpen(): void {
    if (this.closed) throw searchError("session search is closed", "SESSION_SEARCH_CLOSED");
  }
}

/**
 * 单会话内的匹配：标题（只当前那份）与请求的字段文本都要过 `seq` / `time` 区间；
 * 按分降序、同分按 `seq` 升序（上游 `search/within` 同序）。
 */
function withinMatches(docs: SessionDocs, spec: ResolvedWithin): SessionMatch[] {
  const terms = spec.terms;
  if (terms === undefined) return [];
  const found: Array<{ readonly score: number; readonly match: SessionMatch }> = [];
  const consider = (doc: Doc): void => {
    if (!inRange(doc.seq, spec.seq) || !inRange(doc.time, spec.time)) return;
    const hit = matchDoc(doc, terms);
    if (hit === undefined) return;
    found.push({
      score: hit.score,
      match: {
        field: doc.field,
        seq: SessionSeq(doc.seq),
        time: doc.time,
        ...buildExcerpt(doc.text, terms, SNIPPET_CHARS),
      },
    });
  };
  if (spec.searchTitle && docs.title !== undefined) consider(docs.title);
  for (const doc of docs.docs) {
    if (spec.eventFields.includes(doc.field)) consider(doc);
  }
  found.sort(
    (left, right) => right.score - left.score || Number(left.match.seq) - Number(right.match.seq),
  );
  return found.map((entry) => entry.match);
}
