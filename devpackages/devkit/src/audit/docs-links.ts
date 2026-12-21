// 文档判据（九条）：死链 / label 重写文件名 / 裸路径 / 篇幅上限 / 带圈数字 / 只描述现状 / 技能目录自足 /
// 设计八节齐全 / 设计首屏有 `上行：` 行。
//
// **为什么是工具而不是一段规范**：这六条都能机械判定。写在 `.agents/standards/RECORD_FORMAT.md`
// 就只能靠人记；根 `AGENTS.md` 的红线是「能机械检查的规则必须做成工具」。
// 入口是 `just audit` 的同一步（`global-checks.ts` 的 `docs`）——文档跨包，逐包扫描看不到别的包的 md。
//
// 六条判据（每条的正面与反面都有用例，见 `__tests__/docs-links.spec.ts`）：
//   ① dead-link          `[label](相对路径)` 的目标不存在 —— error
//                        （`http(s)://` / `mailto:` / `#锚点` 跳过）
//   ② label-rewrite      label 去掉反引号后等于目标的 basename / 目录名 —— error（文档与目录目标）
//   ② label-rewrite-file 同一条命中落在**代码/配置文件**上 —— error（同一条判据；分两个名字只为报告能看清目标是什么）
//   ③ bare-path          正文里裸着仓库内路径却没做成链接 —— error（存量 0，见下面的实测记录）
//   ④ line-cap           篇幅超上限 —— error（上限按文档类型，见 `lineCapOf`）
//   ⑤ circled-number     正文出现带圈数字 —— error（编号用 `1.` `2.` `3.`）
//   ⑥ history-tense      记录与入口文档写「已废弃 / 迁移自 / 被 X 取代」—— error（记录只写现状）
//   ⑦ skill-escape       `skills/` 内的文档引用了技能目录之外的路径 —— error（技能可搬到别的项目）
//   ⑨ design-sections    设计（`.agents/designs/*.md`）的 `## ` 节不是模板那八个：缺节 / 自创节名 / 带序号 / 重排 —— error
//   ⑩ design-upstream    设计首屏（H1 之后、第一个 `## ` 之前）缺 `上行：` 行 —— error（根写 `上行：无`）
//   ⑧ comment-dead-ref / comment-scratch-ref  二条看**源码注释**里引用的仓内文档 —— 见 `comment-refs.ts`
//
// **为什么 ② 一个判据两个名字**：文档目标报 `label-rewrite`、代码 / 配置目标报 `label-rewrite-file`，
// 分名字只为了报告能一眼看出「命中的目标是什么」，判据完全相同：**label 要说清点进去得到什么，而不是重复
// 目标的文件名或路径**（`[怎么验证](../../.agents/standards/HOW_TO_VERIFY.md)`、[判据矩阵](../../devpackages/devkit/src/audit/rules.ts)）。
// 两档都是 error，存量已清零——改代码/配置目标的 label 也要一并改，别把它当「代码链接可以写文件名」。
//
// **不做的事**（边界写清，免得下一轮顺手加一条没用例的死代码）：图片 `![](…)`、引用式链接 `[a][b]`、
// HTML `<a href>` —— 记录树里一处都没有；真出现了再加（先量后立）。
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

/** 判据名。 */
export type DocRule =
  | "dead-link"
  | "label-rewrite"
  | "label-rewrite-file"
  | "bare-path"
  | "line-cap"
  | "circled-number"
  | "history-tense"
  | "skill-escape"
  | "design-sections"
  | "design-upstream"
  | "comment-dead-ref"
  | "comment-scratch-ref";

/** 判据的档位：`error` 计入退出码，`warn` 只计数。 */
export type DocMode = "error" | "warn";

/** 每条判据的档位与一句话判据（报告标题用，顺序就是报告顺序）。 */
export const DOC_RULES: Readonly<Record<DocRule, { mode: DocMode; summary: string }>> = {
  "dead-link": { mode: "error", summary: "死链（`[label](相对路径)` 的目标必须存在）" },
  "label-rewrite": {
    mode: "error",
    summary: "label 重写文件名（文档与目录链接：说清点进去能得到什么）",
  },
  "label-rewrite-file": {
    mode: "error",
    summary: "label 是代码 / 配置文件名（同一条判据：label 要说清它是什么）",
  },
  "bare-path": { mode: "error", summary: "裸路径（正文里的仓库内路径要做成链接）" },
  "line-cap": {
    mode: "error",
    summary: "篇幅上限（AGENTS / README ≤60 · standards ≤80 · adr / 债 ≤40 · design ≤200 行）",
  },
  "circled-number": { mode: "error", summary: "带圈数字（编号用 1. 2. 3.）" },
  "history-tense": {
    mode: "error",
    summary: "只描述现状（记录与入口文档不写「已废弃 / 迁移自 / 被 X 取代」）",
  },
  "skill-escape": {
    mode: "error",
    summary: "技能目录自足（`skills/` 内的文档只引用技能目录内的路径）",
  },
  "design-sections": {
    mode: "error",
    summary: "设计八节齐全（模板的顺序与节名；不带序号、不自创节名、不重排）",
  },
  "design-upstream": {
    mode: "error",
    summary: "设计首屏有 `上行：` 行（H1 之后、第一节之前；根写 `上行：无`）",
  },
  "comment-dead-ref": {
    mode: "error",
    summary: "注释里的文档引用必须存在（相对路径逐级向上 / 仓库根解析；裸名按记录与规范命名）",
  },
  "comment-scratch-ref": {
    mode: "error",
    summary: "注释不引用 `.scratch`（临时产物不进仓库，写了就是死引用）",
  },
};

/** 一条违规：位置 + 那一行原文 + 为什么不行（报告要能直接定位，不许只说「第 12 行有问题」）。 */
export interface DocViolation {
  readonly rule: DocRule;
  /** 相对仓库根的路径（`/` 分隔）。 */
  readonly file: string;
  /** 1-based 行号。 */
  readonly line: number;
  /** 那一行原文（去首尾空白）：报告里原样给出，能直接搜到。 */
  readonly text: string;
  /** 为什么不行：解析结果 + 怎么改。 */
  readonly why: string;
}

// ── 行内结构：代码跨度与链接

/** 行内跨度 `[start, end)`。 */
type Span = readonly [number, number];

/** 行内代码（反引号成对、等长）：`x` 与 ``x`` 都认，混着用的不认（记录树里没有）。 */
const CODE_SPAN = /(`+)([^`]*?)\1/gu;

/** 行内链接：`[label](target)` 与 `[label](<target>)`。标题（`path "title"`）不支持——记录树里没有。 */
const LINK = /!?\[([^[\]]*)\]\(\s*(?:<([^>]*)>|([^()\s]+))\s*\)/gu;

/** 代码围栏（``` 或 ~~~，允许缩进——列表里的围栏常缩进两个空格）。 */
const FENCE = /^\s*(`{3,}|~{3,})/u;

/** 标题行（`#` 打头）：标题是这份文档自己的名字，不是正文里的引用。 */
const HEADING = /^\s*#{1,6}\s/u;

/** 解析出来的一条行内链接。 */
interface ParsedLink {
  readonly label: string;
  readonly target: string;
  /** 整条链接在行内的跨度（裸路径判定要把它抹成空白，免得同一个路径又被算一次）。 */
  readonly span: Span;
}

/** 一行里解析出来的跨度事实。 */
interface LineFacts {
  readonly code: readonly Span[];
  readonly links: readonly ParsedLink[];
}

/**
 * 一个下标是不是落在某个跨度里。
 * @param spans 跨度列表。
 * @param index 下标。
 */
function isInside(spans: readonly Span[], index: number): boolean {
  return spans.some(([start, end]) => index >= start && index < end);
}

/**
 * 一行里的全部跨度事实。
 * @param raw 一行原文。
 * @returns 行内代码跨度与链接。
 */
function lineFacts(raw: string): LineFacts {
  const code: Span[] = [];
  for (const match of raw.matchAll(CODE_SPAN)) {
    const start = match.index;
    code.push([start, start + match[0].length]);
  }
  const links: ParsedLink[] = [];
  for (const match of raw.matchAll(LINK)) {
    const start = match.index;
    // 图片不在判据里；行内代码里的「链接」不是链接（`` `[x](./y)` `` 是在讲写法）。
    if (match[0].startsWith("!")) continue;
    if (isInside(code, start)) continue;
    links.push({
      label: match[1] ?? "",
      target: match[2] ?? match[3] ?? "",
      span: [start, start + match[0].length],
    });
  }
  return { code, links };
}

/**
 * 逐行给出**代码块之外**的行：围栏那一行本身与围栏里的行都不算正文。
 * @param text 整份文档。
 * @returns 行号（1-based）与原文。
 */
export function proseOf(text: string): readonly { line: number; raw: string }[] {
  const out: { line: number; raw: string }[] = [];
  let fence: string | undefined;
  for (const [index, raw] of text.split(/\r?\n/u).entries()) {
    const opened = FENCE.exec(raw);
    if (opened !== null) {
      const marker = (opened[1] ?? "").slice(0, 1);
      if (fence === undefined) fence = marker;
      else if (fence === marker) fence = undefined;
      continue;
    }
    if (fence !== undefined) continue;
    out.push({ line: index + 1, raw });
  }
  return out;
}

/**
 * 正文里的全部链接（代码块里的不算）。
 * @param text 整份文档。
 * @returns 链接（带行号与那一行原文）。
 */
export function linksOf(text: string): readonly (ParsedLink & { line: number; text: string })[] {
  const out: (ParsedLink & { line: number; text: string })[] = [];
  for (const { line, raw } of proseOf(text)) {
    for (const link of lineFacts(raw).links) out.push({ ...link, line, text: raw.trim() });
  }
  return out;
}

// ── 判据 ① 死链

/**
 * 目标的路径部分（去掉 `#锚点` 与 `?查询`）。
 * @param target 链接目标原文。
 */
export function targetPathOf(target: string): string {
  const hash = target.indexOf("#");
  const noAnchor = hash < 0 ? target : target.slice(0, hash);
  const query = noAnchor.indexOf("?");
  return (query < 0 ? noAnchor : noAnchor.slice(0, query)).trim();
}

/**
 * 这个目标要不要按仓库内路径检查。
 *
 * 跳过三类：空 / 纯锚点（`#x`）、协议相对（`//host`）、带 scheme 的（`http:` / `mailto:` / `file:` …）。
 * 其余一律按「相对当前文件」解析。
 * @param target 链接目标原文。
 */
export function isCheckableTarget(target: string): boolean {
  const path = targetPathOf(target);
  if (path === "") return false;
  if (path.startsWith("//")) return false;
  return !/^[a-z][a-z0-9+.-]*:/iu.test(path);
}

// ── 判据 ② label 重写文件名

/**
 * label 是不是在重写目标的名字。
 *
 * 四种命中（都是「把文件名 / 路径当成了描述」）：等于 basename（`HOW_TO_VERIFY.md`）、等于去掉扩展名的
 * basename（`HOW_TO_VERIFY`）、等于目录名（`adrs`）、**等于或后缀重复目标路径**（`src/schema.ts`、
 * `devpackages/AGENTS.md`）。**说清「点进去得到什么」的 label 不会被命中**：
 * `[怎么验证](../../.agents/standards/HOW_TO_VERIFY.md)` / `[仓库根规则](../AGENTS.md)` / `[决策记录](../adrs)` / `[装配清单](../../apps/zephyr-custom/src/client/client.provide.ts)`。
 *
 * label 里的反引号先去掉（`` [`AGENTS.md`](../AGENTS.md) `` 与 `[AGENTS.md](../AGENTS.md)` 是同一件事）。
 * 这条只管「命中了没有」；命中之后落在文档/目录上还是代码文件上，由调用方分档（见 `DOC_RULES`）。
 * @param label 链接 label 原文。
 * @param target 链接目标原文。
 * @returns 命中的那个名字；没命中返回 `undefined`。
 */
export function rewrittenName(label: string, target: string): string | undefined {
  const clean = label.replace(/`/gu, "").trim();
  if (clean === "") return undefined;
  const path = targetPathOf(target).replace(/\/+$/u, "");
  if (path === "") return undefined;
  const base = path.slice(path.lastIndexOf("/") + 1);
  if (base === "") return undefined;
  if (clean === base) return base;
  const dot = base.lastIndexOf(".");
  if (dot > 0 && clean === base.slice(0, dot)) return base.slice(0, dot);
  // 第四种：label 自己就是一段路径（`src/schema.ts`、`devpackages/AGENTS.md`）——比「等于文件名」更过分，
  // 因为它把地址抄进了 label。比较时把 target 里的 `./` / `../` 段剥掉，只留有效路径。
  const labelPath = clean.replace(/^(\.\.?\/)+/u, "");
  if (labelPath.includes("/")) {
    const effective = path.replace(/^(\.\.?\/)+/u, "");
    if (effective === labelPath || effective.endsWith("/" + labelPath)) return clean;
  }
  return undefined;
}

// ── 判据 ③ 裸路径

// 三类「看着就是仓库里的文件」的写法：仓根目录打头的相对路径、`src/` 打头的（包内路径），
// 以及裸着的 `*.md` 文件名。前面那个后行断言是为了不把 `xpackages/…` 的尾巴当命中。
const BARE_PATTERNS: readonly RegExp[] = [
  /(?<![\w./@-])(?:packages|devpackages|apps|tool|vendor|\.agents)\/[\w./@%-]+/gu,
  /(?<![\w./@-])src\/[\w./@%-]+/gu,
  /(?<![\w./@-])[\w-]+\.md(?![\w-])/gu,
];

/**
 * 一行里裸着的仓库内路径：先把链接与行内代码抹成空白，再按 `BARE_PATTERNS` 找。
 *
 * 标题行不算正文（`# AGENTS.md` / `# packages/agent-ex` 是文档自己的名字，不是「忘了做链接」）。
 * @param raw 一行原文。
 * @param facts 这一行的跨度事实。
 * @returns 裸路径原文（去重、保序）。
 */
function barePathsOfLine(raw: string, facts: LineFacts): string[] {
  if (HEADING.test(raw)) return [];
  const chars = raw.split("");
  for (const [start, end] of [...facts.code, ...facts.links.map((link) => link.span)]) {
    chars.fill(" ", start, end);
  }
  const bare = chars.join("");
  const found: string[] = [];
  for (const pattern of BARE_PATTERNS) {
    for (const match of bare.matchAll(pattern)) {
      const hit = match[0].replace(/[.,;:]+$/u, "");
      if (!found.includes(hit)) found.push(hit);
    }
  }
  return found;
}

// ── 一份文档

// ── 判据 ④ 篇幅上限 / ⑤ 带圈数字 / ⑥ 只描述现状

/** 路径里有没有这一段（`a/.agents/standards/b.ts` 有 `.agents/standards`）。 */
function hasSegment(file: string, segment: string): boolean {
  return (
    file === segment ||
    file.startsWith(segment + "/") ||
    file.includes("/" + segment + "/") ||
    file.endsWith("/" + segment)
  );
}

/** 篇幅上限与类型名的唯一表：改上限只改这里，规范文本只引它。 */
const LINE_CAPS: readonly {
  readonly match: (file: string) => boolean;
  readonly cap: number;
  readonly kind: string;
}[] = [
  {
    match: (file) =>
      file === "AGENTS.md" ||
      file.endsWith("/AGENTS.md") ||
      file === "README.md" ||
      file.endsWith("/README.md"),
    cap: 60,
    kind: "AGENTS / README",
  },
  { match: (file) => hasSegment(file, ".agents/standards"), cap: 80, kind: "规范" },
  { match: (file) => hasSegment(file, ".agents/adrs"), cap: 40, kind: "决策记录" },
  { match: (file) => hasSegment(file, ".agents/debts"), cap: 40, kind: "债" },
  { match: (file) => hasSegment(file, ".agents/designs"), cap: 200, kind: "设计" },
];

/**
 * 这份文档的篇幅上限（行）；不在上限表里返回 `undefined`。
 * @param file 相对仓库根的路径（`/` 分隔）。
 */
export function lineCapOf(
  file: string,
): { readonly cap: number; readonly kind: string } | undefined {
  const hit = LINE_CAPS.find((entry) => entry.match(file));
  return hit === undefined ? undefined : { cap: hit.cap, kind: hit.kind };
}

/**
 * 文本行数（与 `wc -l` 同口径：末尾换行不额外算一行）。
 * @param text 整份文档。
 */
export function lineCountOf(text: string): number {
  const lines = text.split(/\r?\n/u);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines.length;
}

/** 带圈数字（①..⑳）。 */
const CIRCLED_NUMBER = /[\u2460-\u2473]/u;

/** 记录与入口文档里不许出现的演变措辞（规则文本本身在规范与技能里，不进这条判据）。 */
const HISTORY_TENSE = /已废弃|迁移自|被[^，。；、\n]{0,16}取代/u;

/**
 * 这一行去掉行内代码之后的正文（判据只看正文：反引号里的示例与命令不是措辞）。
 * @param raw 一行原文。
 * @param facts 这一行的跨度事实。
 */
function plainTextOf(raw: string, facts: LineFacts): string {
  if (facts.code.length === 0) return raw;
  const chars = raw.split("");
  for (const [start, end] of facts.code) chars.fill(" ", start, end);
  return chars.join("");
}

/**
 * 「只描述现状」管哪些文件：记录树与入口文档；规范与技能是规则文本的家（它们要引用禁词），排除。
 * @param file 相对仓库根的路径。
 */
export function historyTenseAppliesTo(file: string): boolean {
  return !hasSegment(file, ".agents/standards") && !hasSegment(file, ".agents/skills");
}

/**
 * 这份文档所在技能目录（`.agents/skills/<name>`）；不在技能目录里返回 `undefined`。
 * 技能目录内的文档必须自足——技能可能被搬到别的项目，引用技能目录之外的路径在那里是死链。
 * @param file 相对仓库根的路径（`/` 分隔）。
 */
export function skillRootOf(file: string): string | undefined {
  const parts = file.split("/");
  for (let i = 0; i + 3 < parts.length; i += 1) {
    if (parts[i] === ".agents" && parts[i + 1] === "skills") return parts.slice(0, i + 3).join("/");
  }
  return undefined;
}

/**
 * 把相对路径归一化（去掉 `.`、吃掉 `..`）。
 * @param path 以 `/` 分隔的相对路径。
 */
function normalizePath(path: string): string {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

/** 技能文档里越出技能目录的引用：`../` 链与 `.agents/` 打头的项目路径。 */
const SKILL_ESCAPES: readonly RegExp[] = [
  /(?:\.\.\/)+[\w./@%-]+/gu,
  /(?<![\w./@-])\.agents\/[\w./@%-]+/gu,
];

/**
 * 一行里越出技能目录的引用（去重、保序）。
 * @param file 相对仓库根的路径。
 * @param raw 一行原文（行内代码也算：命令里的路径同样会失联）。
 */
function skillEscapesOfLine(file: string, raw: string): string[] {
  const root = skillRootOf(file);
  if (root === undefined) return [];
  const here = dirOf(file);
  const found: string[] = [];
  for (const pattern of SKILL_ESCAPES) {
    for (const match of raw.matchAll(pattern)) {
      const hit = match[0].replace(/[.,;:]+$/u, "");
      const resolved = hit.startsWith(".agents/")
        ? normalizePath(hit)
        : normalizePath(here + "/" + hit);
      if (resolved === root || resolved.startsWith(root + "/")) continue;
      if (!found.includes(hit)) found.push(hit);
    }
  }
  return found;
}

/** 一个路径在盘上是什么。 */
export type PathKind = "file" | "dir" | "missing";

/** 查一个绝对路径的种类。 */
export type KindOf = (path: string) => Promise<PathKind>;

/** 一份文档的判据输入。 */
export interface DocInput {
  /** 相对仓库根的路径（`/` 分隔）。 */
  readonly file: string;
  readonly text: string;
  /** 仓库根的绝对路径。 */
  readonly root: string;
  /** 路径种类（真实 fs 即可：用例造临时目录，不造假 fs）。 */
  readonly kindOf: KindOf;
}

/**
 * 一份文档所在目录（相对仓库根）。
 * @param file 相对路径。
 */
function dirOf(file: string): string {
  const cut = file.lastIndexOf("/");
  return cut < 0 ? "" : file.slice(0, cut);
}

/**
 * 相对目标 → 绝对路径（`/` 打头按仓库根算）。
 * @param root 仓库根。
 * @param here 文档所在目录（相对仓库根）。
 * @param path 目标路径（已去掉锚点）。
 */
function resolveTarget(root: string, here: string, path: string): string {
  return path.startsWith("/") ? join(root, path) : resolve(join(root, here), path);
}

/**
 * 命中「label 重写文件名」之后落在哪一档：文档与目录报 `label-rewrite`，代码 / 配置文件报 `label-rewrite-file`。
 * @param kind 目标在盘上是什么。
 * @param path 目标路径（已去掉锚点）。
 */
function labelRuleOf(kind: PathKind, path: string): DocRule {
  if (kind === "dir" || path.endsWith(".md")) return "label-rewrite";
  return "label-rewrite-file";
}

/** 生成物的首行头注（HTML 注释或 `//` 注释打头）：`checkDoc` 只对它判死链。 */
const GENERATED_DOC = /^(?:<!--\s*@generated\b|\/\/\s*@generated\b)/u;

// ── 设计文档的结构：八节齐全 + 首屏 `上行：` 行
//
// 骨架与模板在 `.agents/skills/zephyr-docs/templates/design.md`；这里判的是**结构**（节名 / 顺序 / 齐全）与首屏
// 那行 `上行：`，不判内容质量。`## ` 节名不带序号、不自创、不重排、八节齐全；首屏（H1 之后、第一节之前）有
// `上行：` 行（根写 `上行：无`）。

/** 设计的八节（顺序即模板顺序；见 `.agents/skills/zephyr-docs/templates/design.md`）。 */
export const DESIGN_SECTIONS: readonly string[] = [
  "背景与问题",
  "现状事实",
  "设计与边界",
  "接口与契约",
  "行为与边界",
  "验收与验证",
  "取舍",
  "风险、已知限制与未决问题",
];

/** 节标题上的序号前缀（`一、` / `1.`）。 */
const SECTION_NUMBER = /^[0-9一二三四五六七八九十]+[、.．]\s*/u;

/** 一行里的 `## ` 节标题（`### ` 与更深的不算）。 */
const SECTION_HEADING = /^##\s+(\S.*?)\s*$/u;

/** 首屏里那行 `上行：`（全角或半角冒号）。 */
const UPSTREAM_LINE = /^上行[：:]/u;

/** 一个 `## ` 节标题。 */
interface SectionHeading {
  readonly line: number;
  readonly raw: string;
  /** 去掉序号前缀后的节名。 */
  readonly name: string;
  /** 标题上带了序号前缀。 */
  readonly numbered: boolean;
}

/**
 * 这篇 md 是不是一篇设计（`<任意>/.agents/designs/<名>.md`）。
 * @param file 相对路径（`/` 分隔）。
 */
export function isDesignDoc(file: string): boolean {
  return /(?:^|\/)\.agents\/designs\/[^/]+\.md$/u.test(file);
}

/**
 * 设计文档里的 `## ` 节标题（围栏里的不算）。
 * @param text 全文。
 */
function sectionHeadingsOf(text: string): SectionHeading[] {
  const out: SectionHeading[] = [];
  for (const { line, raw } of proseOf(text)) {
    const matched = SECTION_HEADING.exec(raw);
    if (matched === null) continue;
    const title = (matched[1] ?? "").trim();
    out.push({
      line,
      raw: raw.trim(),
      name: title.replace(SECTION_NUMBER, "").trim(),
      numbered: SECTION_NUMBER.test(title),
    });
  }
  return out;
}

/**
 * 设计文档的结构判据：八节齐全（模板顺序与节名）+ 首屏 `上行：` 行。
 * @param file 相对路径。
 * @param text 全文。
 */
function designStructureViolationsOf(file: string, text: string): DocViolation[] {
  const out: DocViolation[] = [];
  const lines = proseOf(text);
  const headings = sectionHeadingsOf(text);
  const title = lines.find(({ raw }) => /^#\s/u.test(raw));
  const titleLine = title?.line ?? 1;
  const titleText = (title?.raw ?? "").trim();
  const template = DESIGN_SECTIONS.join(" / ");

  if (headings.length === 0) {
    out.push({
      rule: "design-sections",
      file,
      line: titleLine,
      text: titleText,
      why: "整篇没有 `## ` 节：设计按模板八节写（" + template + "）",
    });
  }
  const seen = new Set<string>();
  let previous = -1;
  let previousName = "";
  for (const heading of headings) {
    if (heading.numbered) {
      out.push({
        rule: "design-sections",
        file,
        line: heading.line,
        text: heading.raw,
        why: "节标题带序号：模板的节名不带序号（去掉 `一、` 这类前缀）",
      });
    }
    const at = DESIGN_SECTIONS.indexOf(heading.name);
    if (at < 0) {
      out.push({
        rule: "design-sections",
        file,
        line: heading.line,
        text: heading.raw,
        why: "不是模板的节名（模板：" + template + "）：自创节名会跟骨架分家",
      });
      continue;
    }
    if (seen.has(heading.name)) {
      out.push({
        rule: "design-sections",
        file,
        line: heading.line,
        text: heading.raw,
        why: "节重复：`" + heading.name + "` 出现了两次",
      });
      continue;
    }
    seen.add(heading.name);
    if (at < previous) {
      out.push({
        rule: "design-sections",
        file,
        line: heading.line,
        text: heading.raw,
        why:
          "节序与模板不一致：`" +
          heading.name +
          "` 应在 `" +
          previousName +
          "` 之前（模板：" +
          template +
          "）",
      });
      continue;
    }
    previous = at;
    previousName = heading.name;
  }
  if (headings.length > 0) {
    for (const name of DESIGN_SECTIONS) {
      if (seen.has(name)) continue;
      out.push({
        rule: "design-sections",
        file,
        line: titleLine,
        text: titleText,
        why: "缺节：`" + name + "`（八节齐全，没有内容的节写「无」）",
      });
    }
  }

  const firstSectionLine = headings[0]?.line ?? Number.MAX_SAFE_INTEGER;
  const hasUpstream = lines.some(
    ({ line, raw }) =>
      (title === undefined || line > title.line) &&
      line < firstSectionLine &&
      UPSTREAM_LINE.test(raw.trim()),
  );
  if (!hasUpstream) {
    out.push({
      rule: "design-upstream",
      file,
      line: titleLine,
      text: titleText,
      why: "首屏缺 `上行：` 行：设计要指一位父篇（`上行：<父篇链接>`；根写 `上行：无`）",
    });
  }
  return out;
}

/**
 * 判一份文档。
 *
 * 生成物（首行 `@generated` 头注，如定义权地图）只判死链：生成文本里的路径 label、裸路径与源文案不是
 * 人工写作，其余判据会误报（例：「定义处」链接的 label 就是路径）。
 * @param input 文档与解析所需的根。
 * @returns 违规列表（空 = 绿）。
 */
export async function checkDoc(input: DocInput): Promise<DocViolation[]> {
  const { file, text, root, kindOf } = input;
  const here = dirOf(file);
  const out: DocViolation[] = [];
  const generated = GENERATED_DOC.test(text);
  for (const { line, raw } of proseOf(text)) {
    const facts = lineFacts(raw);
    const trimmed = raw.trim();
    const plain = plainTextOf(raw, facts);
    if (!generated) {
      const circled = CIRCLED_NUMBER.exec(plain);
      if (circled !== null) {
        out.push({
          rule: "circled-number",
          file,
          line,
          text: trimmed,
          why: "带圈数字 `" + circled[0] + "`：编号一律用 `1.` `2.` `3.`",
        });
      }
    }
    if (!generated) {
      const tense = HISTORY_TENSE.exec(plain);
      if (tense !== null && historyTenseAppliesTo(file)) {
        out.push({
          rule: "history-tense",
          file,
          line,
          text: trimmed,
          why: "写了演变措辞 `" + tense[0] + "`：记录只描述现状（历史由 git 保证）",
        });
      }
    }
    for (const link of facts.links) {
      if (!isCheckableTarget(link.target)) continue;
      const path = targetPathOf(link.target);
      const absolute = resolveTarget(root, here, path);
      const kind = await kindOf(absolute);
      if (kind === "missing") {
        const resolved = relative(root, absolute).split("\\").join("/");
        out.push({
          rule: "dead-link",
          file,
          line,
          text: trimmed,
          why: "目标不存在：`" + path + "` 解析为 `" + resolved + "`",
        });
        continue;
      }
      if (generated) continue;
      const rewritten = rewrittenName(link.label, link.target);
      if (rewritten === undefined) continue;
      out.push({
        rule: labelRuleOf(kind, path),
        file,
        line,
        text: trimmed,
        why:
          "label `" +
          rewritten +
          "` 就是目标的名字：label 要说清「点进去能得到什么」" +
          "（例：`[怎么验证](./HOW_TO_VERIFY.md)`、`[仓库根规则](../AGENTS.md)`）",
      });
    }
    if (!generated) {
      for (const bare of barePathsOfLine(raw, facts)) {
        out.push({
          rule: "bare-path",
          file,
          line,
          text: trimmed,
          why: "正文里裸着 `" + bare + "`：做成链接，label 说清点进去能得到什么",
        });
      }
    }
    if (!generated) {
      for (const escape of skillEscapesOfLine(file, raw)) {
        out.push({
          rule: "skill-escape",
          file,
          line,
          text: trimmed,
          why:
            "技能文档引用了技能目录之外的 `" +
            escape +
            "`：技能可能要搬到别的项目，只引技能内的路径；项目事实写成「项目约定的 X」",
        });
      }
    }
  }
  const limit = generated ? undefined : lineCapOf(file);
  if (limit !== undefined) {
    const total = lineCountOf(text);
    if (total > limit.cap) {
      const all = text.split(/\r?\n/u);
      out.push({
        rule: "line-cap",
        file,
        line: 1,
        text: (all[0] ?? "").trim(),
        why:
          "共 " +
          String(total) +
          " 行，超过 " +
          limit.kind +
          " 上限 " +
          String(limit.cap) +
          " 行：先问哪一段该下沉到它自己的 home",
      });
    }
  }
  if (!generated && isDesignDoc(file)) {
    out.push(...designStructureViolationsOf(file, text));
  }
  return out;
}

// ── 全仓扫描

// 不进判据的目录：产物（`node_modules` / `vendor` / `target` / `dist`）与临时目录
// （`.tmp` 是测试产物、`.scratch` 是人工票据——两处都不进仓库）。
const SKIP_DIRS: ReadonlySet<string> = new Set([
  "node_modules",
  "vendor",
  "target",
  "dist",
  ".git",
  ".tmp",
  ".scratch",
]);

/**
 * 这份 md 在不在判据范围内：`.agents/**` 与每份 `AGENTS.md` / `README.md`。
 * @param path 相对路径（`/` 分隔）。
 */
export function isScannedDoc(path: string): boolean {
  if (!path.endsWith(".md")) return false;
  const parts = path.split("/");
  if (parts.some((part) => SKIP_DIRS.has(part))) return false;
  const base = parts[parts.length - 1] ?? "";
  return base === "AGENTS.md" || base === "README.md" || parts.includes(".agents");
}

/**
 * 递归列出要判的 md（相对 root、`/` 分隔、排好序）。
 * @param root 仓库根。
 */
export async function docFilesOf(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const next = prefix === "" ? entry.name : prefix + "/" + entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(join(dir, entry.name), next);
      } else if (isScannedDoc(next)) out.push(next);
    }
  };
  await walk(root, "");
  return out.sort();
}

/** 全仓文档判据的结果。 */
export interface DocScan {
  /** 判了多少份 md（报告里要说出来：扫空 = 绿是假绿）。 */
  readonly files: number;
  readonly violations: readonly DocViolation[];
}

/**
 * 真实 fs 上的路径种类。
 * @param path 绝对路径。
 */
async function realKindOf(path: string): Promise<PathKind> {
  return await stat(path).then(
    (info) => (info.isDirectory() ? "dir" : "file"),
    () => "missing",
  );
}

/**
 * 扫一个仓库。
 * @param root 仓库根的绝对路径。
 * @returns 份数与违规。
 */
export async function scanDocs(root: string): Promise<DocScan> {
  const files = await docFilesOf(root);
  const violations: DocViolation[] = [];
  for (const file of files) {
    const text = await readFile(join(root, file), "utf8");
    violations.push(...(await checkDoc({ file, text, root, kindOf: realKindOf })));
  }
  return { files: files.length, violations };
}

/**
 * 一条违规的报告文本：`文件:行  判据` + 那一行原文 + 为什么不行。
 * @param violation 违规。
 */
export function formatViolation(violation: DocViolation): string {
  return [
    violation.file + ":" + String(violation.line) + "  " + violation.rule,
    "    原文 | " + violation.text,
    "    问题 | " + violation.why,
  ].join("\n");
}
