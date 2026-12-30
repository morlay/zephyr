// 检索文本的口径：清洗、折叠、词项、匹配、打分与摘要。
//
// 口径照上游 `@deepseek-ai/dsh-session-search-sqlite` 的 text / match（同一套公式、同一套 span 口径），
// 去掉的只有 FTS 候选筛选（trigram / CJK bigram 索引）：第一版在内存里逐段文本验证，
// 命中与否、排序与高亮仍与上游同一口径。
//
// 折叠（NFKC + 小写）是**逐码点独立**映射：原文里的一段子串一定折成折叠文本里的一段子串，
// 匹配位置才能映射回原文的 UTF-16 区间（高亮 span 的 `[start, end)`）。

/** 一次匹配的摘要：高亮的两个下标是 `snippet` 里的 UTF-16 码元区间 `[start, end)`。 */
export interface ExcerptSpan {
  readonly start: number;
  readonly end: number;
}

/** 摘出来的片段与它的高亮区间（升序、不重叠）。 */
export interface Excerpt {
  readonly snippet: string;
  readonly highlights: readonly ExcerptSpan[];
}

/** 一个查询词：折叠后的文本与它的码点数。 */
export interface QueryTerm {
  readonly folded: string;
  readonly length: number;
}

/** 编好的查询：每个词都必须出现在同一段文本里（AND）。 */
export interface CompiledQuery {
  readonly terms: readonly QueryTerm[];
}

/** 一段文本的匹配事实（打分的输入）。 */
export interface TextMatch {
  /** 所有词的出现次数之和（词之间可重叠）。 */
  readonly hits: number;
  /** 折叠后的整段文本就是查询本身（单个词，或所有词按序以单个空格相连）。 */
  readonly whole: boolean;
  /** 每个词最好的那次出现达到的词边界级别：2 两端、1 一端、0 都没有（按查询词顺序）。 */
  readonly words: readonly number[];
  /** 按查询顺序连续出现的词最多连成多少个折叠码元（至少是最长的那个词）。 */
  readonly run: number;
  /** 覆盖所有词的最短片段有多长（折叠码元）。 */
  readonly span: number;
  /** 所有词合起来多少个折叠码元。 */
  readonly query: number;
  /** 折叠后文本的 UTF-16 长度。 */
  readonly length: number;
}

/** 每个词记录多少处出现（用于按序连续与紧凑度分析；更后面的只计数）。 */
const TRACKED_OCCURRENCES = 64;

/** 两个相邻查询词之间允许隔着几个非词码元（如 `: ` 或 ` - `）。 */
const PHRASE_GAP = 3;

const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}_]/u;

/**
 * 归一化成存储形态：规范合成（NFC）、NUL 变空格、每一段空白折成一个空格、去两端空白。
 * @param text - 抽出来的事件文本或标题。
 * @returns 归一化后的文本；什么都不剩时是空串。
 */
export function cleanText(text: string): string {
  return text.normalize("NFC").replaceAll("\0", " ").replace(/\s+/gu, " ").trim();
}

/**
 * 一个字符串有几个码点（不是 UTF-16 码元）。
 * @param text - 任意字符串。
 * @returns 码点数。
 */
export function codePointLength(text: string): number {
  return Array.from(text).length;
}

/**
 * 单个码点的折叠：先 NFKC，再小写（独立映射，不看上下文）。
 * @param codePoint - 一个码点（字符串）。
 * @returns 折叠形态，可能比入参长。
 */
export function foldCodePoint(codePoint: string): string {
  return codePoint.normalize("NFKC").toLowerCase();
}

/** 文本是不是纯 ASCII（它的原生小写就等于逐码点折叠）。 */
function isAscii(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) > 0x7f) return false;
  }
  return true;
}

/**
 * 折叠一段文本用于匹配（等于对每个码点应用 {@link foldCodePoint}）。
 * @param text - 存储文本或查询文本。
 * @returns 折叠后的文本。
 */
export function foldText(text: string): string {
  // 纯 ASCII 的原生小写就等于逐码点折叠。
  if (isAscii(text)) return text.toLowerCase();
  let folded = "";
  for (const point of text) folded += foldCodePoint(point);
  return folded;
}

/** 折叠后的文本，以及每个折叠码元来自原文的哪一段。 */
export interface FoldedText {
  /** 折叠文本，等于 {@link foldText} 的结果。 */
  readonly folded: string;
  /** `starts[i]` 是产生第 i 个折叠码元的码点在原文里的起点；最后多一格是原文长度。 */
  readonly starts: readonly number[];
  /** `ends[i]` 是该码点在原文里的终点（不含）。 */
  readonly ends: readonly number[];
}

/**
 * 折叠文本并记下每个折叠码元来自原文哪里，供把折叠区间的匹配映射回原文区间。
 * @param text - 存储文本。
 * @returns 折叠文本与它的原文偏移。
 */
export function foldWithOffsets(text: string): FoldedText {
  let folded = "";
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const point of text) {
    const piece = foldCodePoint(point);
    const end = offset + point.length;
    for (let unit = 0; unit < piece.length; unit += 1) {
      starts.push(offset);
      ends.push(end);
    }
    folded += piece;
    offset = end;
  }
  starts.push(offset);
  ends.push(offset);
  return { folded, starts, ends };
}

/**
 * 把查询切成词项：引号里的一段是一个词（可以含空格），没闭合的引号一直到查询末尾；其余按空白切。
 * 折叠后什么都不剩的词丢掉。
 * @param query - 调用方的查询文本（已通过非空校验）。
 * @returns 编好的查询；一个词都不剩时 `undefined`。
 */
export function compileQuery(query: string): CompiledQuery | undefined {
  const normalized = cleanText(query);
  const seen = new Set<string>();
  const terms: QueryTerm[] = [];
  for (const match of normalized.matchAll(/"([^"]*)"?|(\S+)/gu)) {
    const folded = foldText((match[1] ?? match[0]).trim());
    if (folded === "" || seen.has(folded)) continue;
    seen.add(folded);
    terms.push({ folded, length: codePointLength(folded) });
  }
  return terms.length === 0 ? undefined : { terms };
}

/**
 * 验证每个词都出现在这段文本里，并给出这段文本上的匹配事实。
 * @param text - 存储文本。
 * @param terms - 查询词。
 * @returns 匹配事实；有词不在时 `undefined`。
 */
export function matchText(text: string, terms: readonly QueryTerm[]): TextMatch | undefined {
  return analyze(foldText(text), terms);
}

/** 匹配事实再加上「最好的那段从哪开始」（摘要按它定位）。 */
interface Analysis extends TextMatch {
  readonly focus: number;
}

function isWordChar(text: string, index: number): boolean {
  if (index < 0 || index >= text.length) return false;
  const code = text.codePointAt(index);
  if (code === undefined) return false;
  // 低代理是前一个码元开始的码点的后半段。
  const start = code >= 0xdc00 && code <= 0xdfff && index > 0 ? index - 1 : index;
  const point = text.codePointAt(start);
  return point !== undefined && WORD_CHAR_RE.test(String.fromCodePoint(point));
}

function boundaryClass(folded: string, at: number, term: string): number {
  const opensWord = isWordChar(term, 0) && isWordChar(folded, at - 1) ? 0 : 1;
  if (opensWord === 0) return 0;
  const closesWord =
    isWordChar(term, term.length - 1) && isWordChar(folded, at + term.length) ? 0 : 1;
  return opensWord + closesWord;
}

/**
 * 每个词找一次，各记录最多 {@link TRACKED_OCCURRENCES} 处位置；据此算每个词的词边界、
 * 按序连续的最长词串，以及覆盖所有词的最短片段。
 */
function analyze(folded: string, terms: readonly QueryTerm[]): Analysis | undefined {
  let hits = 0;
  const words: number[] = [];
  const positions: number[][] = [];
  for (const term of terms) {
    let at = folded.indexOf(term.folded);
    if (at === -1) return undefined;
    let best = 0;
    const found: number[] = [];
    while (at !== -1) {
      hits += 1;
      if (best < 2) best = Math.max(best, boundaryClass(folded, at, term.folded));
      if (found.length < TRACKED_OCCURRENCES) found.push(at);
      at = folded.indexOf(term.folded, at + term.folded.length);
    }
    words.push(best);
    positions.push(found);
  }
  const lengths = terms.map((term) => term.folded.length);
  const query = lengths.reduce((sum, length) => sum + length, 0);
  const longest = longestRun(folded, terms, positions);
  // 单个词自己就是覆盖；把所有词连成一串的连续段本身就是最短覆盖。
  let cover: { readonly span: number; readonly at: number };
  if (terms.length === 1) cover = { span: query, at: positions[0]?.[0] ?? 0 };
  else if (longest.terms === terms.length)
    cover = { span: longest.end - longest.at, at: longest.at };
  else cover = shortestCover(positions, lengths);
  return {
    hits,
    whole: folded === terms.map((term) => term.folded).join(" "),
    words,
    run: Math.max(longest.run, ...lengths),
    span: cover.span,
    query,
    length: folded.length,
    focus: longest.terms >= 2 ? longest.at : cover.at,
  };
}

/** 一个词结束之后下一个词可以开始的位置（最多跳过 {@link PHRASE_GAP} 个非词码元）。 */
function phraseNext(folded: string, end: number, next: string): number | undefined {
  for (let gap = 0; gap <= PHRASE_GAP; gap += 1) {
    if (gap > 0 && isWordChar(folded, end + gap - 1)) return undefined;
    if (folded.startsWith(next, end + gap)) return end + gap;
  }
  return undefined;
}

/** 找到的最长连续词串：折叠码元长度、词数、起止偏移。 */
interface Run {
  readonly run: number;
  readonly terms: number;
  readonly at: number;
  readonly end: number;
}

/** 按查询顺序、仅隔短非词间隙的最长连续词串。 */
function longestRun(
  folded: string,
  terms: readonly QueryTerm[],
  positions: readonly number[][],
): Run {
  let best: Run = { run: 0, terms: 0, at: 0, end: 0 };
  for (let first = 0; first + 1 < terms.length; first += 1) {
    const firstTerm = terms[first];
    if (firstTerm === undefined) continue;
    for (const start of positions[first] ?? []) {
      let end = start + firstTerm.folded.length;
      let count = 1;
      let units = firstTerm.folded.length;
      for (let next = first + 1; next < terms.length; next += 1) {
        const term = terms[next]?.folded;
        if (term === undefined) break;
        const at = phraseNext(folded, end, term);
        if (at === undefined) break;
        end = at + term.length;
        count += 1;
        units += term.length;
      }
      if (count >= 2 && units > best.run) best = { run: units, terms: count, at: start, end };
      if (best.terms === terms.length) return best;
    }
  }
  return best;
}

/**
 * 覆盖每个词一次出现的最短片段：对所有出现位置按文本次序走一遍滑动窗口。
 * 窗口的结束取首尾两处出现的较晚终点（窗口中间那个更长的词可能结束得更晚）。
 */
function shortestCover(
  positions: readonly number[][],
  lengths: readonly number[],
): { readonly span: number; readonly at: number } {
  const all: Array<{ readonly at: number; readonly term: number }> = [];
  positions.forEach((found, term) => {
    for (const at of found) all.push({ at, term });
  });
  all.sort((left, right) => left.at - right.at);
  const inWindow: number[] = Array.from({ length: positions.length }, () => 0);
  let covered = 0;
  let left = 0;
  let best = { span: Number.POSITIVE_INFINITY, at: 0 };
  for (const entry of all) {
    if (inWindow[entry.term] === 0) covered += 1;
    inWindow[entry.term] = (inWindow[entry.term] ?? 0) + 1;
    while (covered === positions.length) {
      const first = all[left];
      if (first === undefined) break;
      const end = Math.max(
        entry.at + (lengths[entry.term] ?? 0),
        first.at + (lengths[first.term] ?? 0),
      );
      if (end - first.at < best.span) best = { span: end - first.at, at: first.at };
      inWindow[first.term] = (inWindow[first.term] ?? 0) - 1;
      if (inWindow[first.term] === 0) covered -= 1;
      left += 1;
    }
  }
  return best;
}

/**
 * 一段命中文本的相关性（还没乘字段权重）。
 * 查询词按序连在一起的最靠前（看最长连续段覆盖了查询的多大比例）；其次是词作为整词出现；
 * 再次是词挨得近。出现得多缓慢加分，文本越长扣得越多（整句命中时扣得少）。
 * @param match - 验证过的匹配事实。
 * @returns 一个正数分。
 */
export function matchScore(match: TextMatch): number {
  const occurrences = 1 + Math.log(match.hits);
  const words = match.words.reduce((sum, word) => sum + word, 0) / match.words.length;
  const phrase = match.run / match.query;
  const near = Math.min(1, match.query / match.span);
  const cohesion = 1 + 2 * phrase * phrase + 0.5 * near;
  // 整词命中最多算长词内部命中的四倍，足以压过任何字段权重比。
  const exactness = (match.whole ? 2 : 1) * (1 + 1.5 * words);
  return (
    (occurrences * exactness * cohesion) /
    (1 + Math.log1p(match.length / 1000) * (1 - 0.5 * phrase))
  );
}

/**
 * 造一段最多 `maxChars` 个码点的摘要，围住命中的最好那段（最长连续词串；否则是覆盖所有词的最短片段）。
 * 摘要里最多前四分之一放在这段之前（免得前面偶然出现的一处把命中挤出视野）。
 * 摘要里的每一处词出现都按 UTF-16 区间高亮。
 * @param text - 存储文本。
 * @param terms - 查询词。
 * @param maxChars - 摘要上限（码点数，至少 3）。
 * @returns 摘要与它的高亮区间。
 */
export function buildExcerpt(text: string, terms: readonly QueryTerm[], maxChars: number): Excerpt {
  if (text === "") return { snippet: "", highlights: [] };
  const { folded, starts, ends } = foldWithOffsets(text);
  const spans: ExcerptSpan[] = [];
  for (const term of terms) {
    for (
      let at = folded.indexOf(term.folded);
      at !== -1;
      at = folded.indexOf(term.folded, at + term.folded.length)
    ) {
      const start = starts[at];
      const end = ends[at + term.folded.length - 1];
      if (start !== undefined && end !== undefined) spans.push({ start, end });
    }
  }
  const all = mergeSpans(spans);
  const points = Array.from(text);
  if (points.length <= maxChars) return { snippet: text, highlights: all };

  const offsets: number[] = [0];
  for (const point of points) offsets.push((offsets[offsets.length - 1] ?? 0) + point.length);
  const focus = analyze(folded, terms)?.focus;
  const focusUnit = focus === undefined ? (all[0]?.start ?? 0) : (starts[focus] ?? 0);
  let matchPoint = 0;
  while (matchPoint + 1 < points.length && (offsets[matchPoint + 1] ?? 0) <= focusUnit)
    matchPoint += 1;

  // 两端被裁掉就各加一个省略号；省略号也算在上限里。
  const total = points.length;
  const fits = (start: number, end: number): boolean =>
    end - start + (start > 0 ? 1 : 0) + (end < total ? 1 : 0) <= maxChars;
  let startPoint = Math.max(0, matchPoint - Math.floor(maxChars / 4));
  let endPoint = Math.min(total, startPoint + maxChars);
  while (!fits(startPoint, endPoint)) endPoint -= 1;
  if (endPoint === total) {
    startPoint = Math.max(0, total - maxChars);
    while (!fits(startPoint, total)) startPoint += 1;
  }
  const prefix = startPoint > 0 ? "…" : "";
  const suffix = endPoint < total ? "…" : "";
  const from = offsets[startPoint] ?? 0;
  const to = offsets[endPoint] ?? text.length;
  const core = text.slice(from, to);
  const snippet = `${prefix}${core}${suffix}`;
  const shift = prefix.length - from;
  const visible = all
    .filter((span) => span.end > from && span.start < to)
    .map((span) => ({
      start: Math.max(from, span.start) + shift,
      end: Math.min(to, span.end) + shift,
    }));
  return { snippet, highlights: mergeSpans(visible) };
}

/**
 * 把高亮区间按起点排序，重叠或相接的合成一段。
 * @param spans - 同一段文本里的区间。
 * @returns 升序、不重叠的区间。
 */
function mergeSpans(spans: readonly ExcerptSpan[]): ExcerptSpan[] {
  const merged: ExcerptSpan[] = [];
  for (const span of [...spans].sort(
    (left, right) => left.start - right.start || left.end - right.end,
  )) {
    const previous = merged.at(-1);
    if (previous !== undefined && span.start <= previous.end) {
      merged[merged.length - 1] = { start: previous.start, end: Math.max(previous.end, span.end) };
    } else {
      merged.push(span);
    }
  }
  return merged;
}
