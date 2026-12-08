// 钉**事件面的载荷类型名不能裸着**：上游包根只是「再转出一次」时，包根仍是它的真出口。
//
// 缺陷的形状：`eventsOf` 从签名原文里抽出 `DomainChanged` 之类的名字，说明符验证那一步按**契约成员**
// 的口径处置——「转出源在 `exports` 里没有具名键」就删掉名字，让成员退回 `X["m"]` 索引访问形态。
// 事件载荷没有那条退路：名字写不出去就是 TS2304（实测 `dsh-storage-domain` 的 `DomainChanged`、
// `dsh-fs` 的 `FsTarget` / `FsObservation` / `FsWriteIntent`——上游 `packages.json` 只有 `./src/*` 通配）。
//
// 所以这里钉的是**生成器的输出**：产物里每个载荷类型名都得有 import，本文件声明的类名与语言内建除外。
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { generateContracts } from "../generate.ts";

/** 仓库根：从 cwd 往上找，不假设 cwd（与 `endpoint-imports.spec.ts` 同一份探测）。 */
const repoRoot = await (async (): Promise<string> => {
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    const found = await access(join(dir, "vendor", "deepseek-harness", "package-exports.json")).then(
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

/** **语言内建 / 全局类型**：它们不需要 import。 */
const BUILTIN_TYPES = new Set([
  "Promise", "AbortSignal", "Array", "ReadonlyArray", "Record", "Readonly", "Partial",
  "Required", "Pick", "Omit", "Exclude", "Extract", "NonNullable", "ReturnType",
  "Parameters", "InstanceType", "Object", "String", "Number", "Boolean", "Map", "Set",
  "WeakMap", "WeakSet", "Date", "Error", "RegExp", "Symbol", "Function", "JSON",
  "Uint8Array", "ArrayBuffer", "Iterable", "AsyncIterable", "Iterator",
]);

/**
 * 一份事件产物里**出现、却没出现在 import 段**的类型名（应当恒为空）。
 *
 * 与 `endpoint-imports.spec.ts` 的 `bareTypeNamesOf` 差一处：**不看缩进**。事件类头跨行
 * （`EventEmitter<[FsTarget, object | undefined], Promise<{` 后面还有 `version: FsVersion;`），
 * 按「两个空格缩进」只扫成员行会漏掉续行里的名字。注释行跳过（上游事件名的说明在那里）。
 * @param text - 事件产物文本。
 * @returns 裸名字（排序）；空数组表示没有裸名字。
 */
function bareEventTypeNamesOf(text: string): string[] {
  const known = new Set<string>();
  for (const match of text.matchAll(/import (?:type )?\{([^}]*)\}/gu)) {
    for (const raw of (match[1] ?? "").split(",")) {
      // `FsWriteIntent as FsWriteIntentPayload` 两种写法都算「有出处」。
      for (const part of raw.split(/\s+as\s+/u)) {
        const name = part.trim();
        if (name !== "") known.add(name);
      }
    }
  }
  for (const match of text.matchAll(/export class ([A-Za-z0-9_]+)/gu)) {
    const name = match[1];
    if (name !== undefined) known.add(name);
  }
  const bare = new Set<string>();
  for (const line of text.split(String.fromCharCode(10))) {
    if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*") || line.trimStart().startsWith("/**")) continue;
    for (const match of line.matchAll(/\b[A-Z][A-Za-z0-9_]*\b/gu)) {
      const name = match[0];
      if (known.has(name) || BUILTIN_TYPES.has(name)) continue;
      bare.add(name);
    }
  }
  return [...bare].sort();
}

describe("事件面：载荷类型名必须有 import（包根是真出口时就写包根）", () => {
  test("`dsh-storage-domain`：`DomainChanged` 与事件类同名，走 `as DomainChangedPayload` 的包根 import", async () => {
    const artifacts = await generateContracts({
      upstreamRoot,
      packages: ["@deepseek-ai/dsh-storage-domain"],
      owners: ["@morlay/dsh-storage"],
      write: false,
    });
    const text = artifacts
      .flatMap((artifact) => artifact.files)
      .find((file) => file.path.endsWith("/storage-domain.events.ts"))?.text ?? "";
    expect(text).toContain('import type { DomainChanged as DomainChangedPayload } from "@deepseek-ai/dsh-storage-domain";');
    expect(bareEventTypeNamesOf(text)).toEqual([]);
  }, 60_000);

  test("`dsh-client-connection`：`ServerResponse` 按事件声明文件解析成 `node:http` 的，不是上游 RPC 信封的同名接口", async () => {
    // 上游同一个包里有**两个** `ServerResponse`：`src/rpc.ts` 的 RPC 信封，与 `node:http` 的响应对象。
    // `connection/request` 那条签名的局部名指后者（`src/index.ts` 第 3 行 import 的就是它），
    // 而整包表会让 `rpc-schema` / `client/api` 里那两处转出盖掉它——类型上都「有」，语义是另一回事。
    const artifacts = await generateContracts({
      upstreamRoot,
      packages: ["@deepseek-ai/dsh-client-connection"],
      owners: ["@morlay/zephyr-app"],
      write: false,
    });
    const text =
      artifacts
        .flatMap((artifact) => artifact.files)
        .find((file) => file.path.endsWith("/client-connection.events.ts"))?.text ?? "";
    expect(text).toContain('import type { IncomingMessage, ServerResponse } from "node:http";');
    expect(text).not.toContain('ServerResponse } from "@deepseek-ai/dsh-client-connection"');
    expect(bareEventTypeNamesOf(text)).toEqual([]);
  }, 60_000);

  test("`dsh-fs`：四个意图事件的载荷都带出处，没有裸名字", async () => {
    const artifacts = await generateContracts({
      upstreamRoot,
      packages: ["@deepseek-ai/dsh-fs"],
      owners: ["@morlay/dsh-fs"],
      write: false,
    });
    const text = artifacts
      .flatMap((artifact) => artifact.files)
      .find((file) => file.path.endsWith("/fs.events.ts"))?.text ?? "";
    expect(text).toContain('import type {');
    expect(text).toContain("FsTarget");
    expect(bareEventTypeNamesOf(text)).toEqual([]);
  }, 60_000);
});