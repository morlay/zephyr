// 钉**端点面的 import 不能丢**：上游 typert 产物自己缺 import 时，我们靠「签名解析」补上。
//
// 缺陷的形状（实测 9 个上游包同一形状：`interaction/commands` / `interaction/user-questions` /
// `client/file-upload` / `experimental/claude-code-mods` / `goal/goal` / `team/agent-team` 等）：
// `lib/typert.remote-client.ts` 的签名里用了 `SessionId`，而它自己的 `import type` 段只 import 了
// `SessionSeq`（`interaction/commands/lib/typert.remote-client.ts:142` 只 import `SessionSeq`，
// `:146` 起就用 `SessionId`）。vendor 只读，不能改上游——只能在我们这一端补。
//
// 补的位置是 `endpointOf` → `signatureSpecifiersOf`（契约面与端点面**同一套三步判定**），
// 而它之所以曾失效，是因为兜底那一步（`carrierExportingTypeOf`）看不见 `_internal/` 里转出的名字。
//
// **教训（b9b513a6）**：那次是**手改 `@generated` 文件**把这一行补上的，重生成就被抹掉——
// 手改生成物只是把缺陷藏起来。凡是「重生成会丢」的东西，必须落在生成器里，不能落在产物里。
// 所以这里钉的是**生成器的输出**，不是某个已提交的产物文件。
import { access, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { generateContracts } from "../generate.ts";

/**
 * 仓库根：**从 cwd 往上找**，不假设 cwd。
 *
 * `pnpm exec vitest run devpackages` 在仓库根跑，`cd devpackages && pnpm exec vitest run …` 在 `devpackages/`
 * 跑——写死 `resolve(cwd, "..")` 只在后者对（前者会指到仓库外面，用例就假红）。
 */
const repoRoot = await (async (): Promise<string> => {
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    // 异步探测（`no-sync` 规则）：`access` 成功即「这个目录是仓库根」。
    const found = await access(
      join(dir, "vendor", "deepseek-harness", "package-exports.json"),
    ).then(
      () => true,
      () => false,
    );
    if (found) return dir;
    dir = resolve(dir, "..");
  }
  return process.cwd();
})();
/** 上游根（只读副本）。 */
const upstreamRoot = join(repoRoot, "vendor", "deepseek-harness");

/** **内建 / 全局类型**：它们不需要 import。 */
const BUILTIN_TYPES = new Set([
  "Promise",
  "AbortSignal",
  "Array",
  "ReadonlyArray",
  "Record",
  "Readonly",
  "Partial",
  "Required",
  "Pick",
  "Omit",
  "Exclude",
  "Extract",
  "NonNullable",
  "ReturnType",
  "Parameters",
  "InstanceType",
  "Object",
  "String",
  "Number",
  "Boolean",
  "Map",
  "Set",
  "WeakMap",
  "WeakSet",
  "Date",
  "Error",
  "RegExp",
  "Symbol",
  "Function",
  "JSON",
  "Uint8Array",
  "ArrayBuffer",
  "Iterable",
  "AsyncIterable",
  "Iterator",
]);

/**
 * 一份端点产物里**签名用到、却没出现在 import 段**的类型名（应当恒为空）。
 *
 * 判据不看某个具体名字（`SessionId` 只是这次撞上的那个）：换一个上游、换一个名字，
 * 丢 import 的形状完全一样——所以要按**通式**判：签名行里的大写标识符，要么被 import 了，
 * 要么是本文件声明的类名，要么是内建类型。
 * @param text - 端点产物文本。
 * @returns 裸名字（排序）；空数组表示没有裸名字。
 */
function bareTypeNamesOf(text: string): string[] {
  const imported = new Set<string>();
  for (const match of text.matchAll(/import (?:type )?\{([^}]*)\}/gu)) {
    for (const raw of (match[1] ?? "").split(",")) {
      const name = (raw.trim().split(/\s+as\s+/u)[0] ?? "").trim();
      if (name !== "") imported.add(name);
    }
  }
  for (const match of text.matchAll(/export class ([A-Za-z0-9_]+)/gu)) {
    const name = match[1];
    if (name !== undefined) imported.add(name);
  }
  const bare = new Set<string>();
  for (const line of text.split(String.fromCharCode(10))) {
    // 只看**成员行**（两个空格缩进）：文件头的注释里也会出现大写词，那不该算。
    if (!/^ {2}\S/u.test(line)) continue;
    for (const match of line.matchAll(/\b[A-Z][A-Za-z0-9_]*\b/gu)) {
      const name = match[0];
      if (imported.has(name) || BUILTIN_TYPES.has(name)) continue;
      bare.add(name);
    }
  }
  return [...bare].sort();
}

describe("端点面：上游产物自己缺 import 时，靠签名解析补上", () => {
  test("`dsh-command` 的端点保留 `SessionId` 的 import，且不留任何裸名字", async () => {
    // 上游只读副本是仓库的一部分（`git status vendor/` 必须为空）。不在就说明 checkout 不完整——
    // 这时**要红**，不能悄悄空转：一条失效的钉子比没有钉子更坏。
    const manifestText = await readFile(join(upstreamRoot, "package-exports.json"), "utf8").catch(
      () => undefined,
    );
    expect(manifestText).toBeDefined();
    const artifacts = await generateContracts({
      upstreamRoot,
      packages: ["@deepseek-ai/dsh-commands"],
      owners: ["@morlay/dsh-command"],
      write: false,
    });
    const endpoint = artifacts
      .flatMap((artifact) => artifact.files)
      .find((file) => file.path.endsWith("/commands.endpoint.ts"));
    expect(endpoint).toBeDefined();
    const text = endpoint?.text ?? "";
    // ① 具体回归：上游产物只 import 了 `SessionSeq`，而签名用的是 `SessionId`。
    expect(text).toContain('import type { SessionId } from "@morlay/dsh-session/contract";');
    // ② 通式：任何一个签名类型名都不许「有名字、没 import」（TS2304 的那一半）。
    expect(bareTypeNamesOf(text)).toEqual([]);
    // **整轮生成一次真上游包**（解析源码 + 查 exports），单机约 2s；并行跑全仓测试时要给足时间，
    // 否则它会以「超时」而不是「判据红」的方式失败。
  }, 60_000);
});

// 事件面的同一条判据（G10：承载者出口只在「本包引得到它」时才有意义）。缺它时实测的产物是
// `@morlay/zephyr-ui` 的事件文件写 `import type { SessionId } from "@morlay/dsh-session/contract"`——
// 框架层引了能力层（`just audit` 的层方向红）且它根本没声明那个依赖。
describe("事件面：框架层不写上层承载者的出口", () => {
  test("`zephyr-ui` 的 `sidebar-right/drop-outside` 载荷里 `SessionId` 直连上游出口", async () => {
    const artifacts = await generateContracts({
      upstreamRoot,
      packages: ["@deepseek-ai/dsh-client-ui-sidebar-right"],
      owners: ["@morlay/zephyr-ui"],
      write: false,
    });
    const events = artifacts
      .flatMap((artifact) => artifact.files)
      .find((file) => file.path.endsWith("/client-ui-sidebar-right.events.ts"));
    expect(events).toBeDefined();
    const text = events?.text ?? "";
    expect(text).toContain('import type { SessionId } from "@deepseek-ai/dsh-session/types";');
    expect(text).not.toContain("@morlay/dsh-session/contract");
  }, 60_000);
});
