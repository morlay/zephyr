// 端点面从上游 typert 产物读的地方（`src/endpoint-from-artifact.ts` 与 `src/endpoint.ts` 的组名读取）：
// ① 组名两级来源（源码字面量优先、读不到退回产物）；② `TYPERT_REMOTE` 的解析与它结构变了必须响。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { namespaceFromArtifact, namespaceOf } from "../endpoint.ts";
import { readArtifactEndpoints } from "../endpoint-from-artifact.ts";
import { parseSync, type ParsedFile } from "../oxc.ts";

/** 一份最小的 `lib/typert.remote-client.ts`（形状按真产物：`TYPERT_REMOTE.descriptors` + `TypertRemoteMap`）。 */
const ARTIFACT = [
  "import type { SessionId } from '@deepseek-ai/dsh-session/types'",
  "import type { Agent } from '@deepseek-ai/dsh-agent/types'",
  "",
  "export const TYPERT_REMOTE: TypertRemoteContribution = {",
  "  package: '@deepseek-ai/dsh-terminal-controller',",
  "  descriptors: [",
  "    {",
  "      namespace: 'terminal',",
  "      method: 'list',",
  "      mode: 'stream',",
  "      parameters: [",
  "        { name: 'agent', wire: 'agentId', source: 'lookup', codec: { mode: 'strict', typeSymbol: '@deepseek-ai/dsh-session/types#SessionId', create: f } },",
  "        { name: 'limit', wire: 'limit', source: 'json', codec: { mode: 'strict', typeSymbol: 'number', create: g } },",
  "      ],",
  "      cancellation: { parameter: 'signal' },",
  "    },",
  "    { namespace: 'terminal', method: 'attach', parameters: [] },",
  "    { namespace: 'other', method: 'ping', parameters: [] },",
  "  ],",
  "}",
  "",
  "declare module '@deepseek-ai/dsh-typert-protocol' {",
  "  interface TypertRemoteMap {",
  "    'terminal/list': (agent: Agent, limit?: number, signal?: AbortSignal) => RemoteStreamHandle<String, never>",
  "    'terminal/attach': () => Promise<RemoteResult<boolean>>",
  "    'other/ping': () => Promise<RemoteResult<boolean>>",
  "  }",
  "}",
].join("\n");

describe("readArtifactEndpoints：从产物读组名与方法面", () => {
  test("按组名分组、缺省 mode 是 request、wire 参数与 lookup 的 wire 类型都读出来", () => {
    const parsed = readArtifactEndpoints(ARTIFACT, "artifact.ts");
    expect(parsed).toBeDefined();
    expect(parsed?.groups.map((group) => group.namespace)).toEqual(["other", "terminal"]);
    const terminal = parsed?.groups.find((group) => group.namespace === "terminal");
    expect(terminal?.methods.map((method) => method.name)).toEqual(["list", "attach"]);
    const list = terminal?.methods[0];
    expect(list?.mode).toBe("stream");
    expect(list?.parameters).toEqual(["agentId", "limit"]);
    // `source: 'lookup'` 的形参 → wire 上的类型名（`codec.typeSymbol` 的 `#` 之后那段）。
    expect(list?.lookupTypes.get("agent")).toBe("SessionId");
    expect(list?.signature).toBe(
      "(agent: Agent, limit?: number, signal?: AbortSignal) => RemoteStreamHandle<String, never>",
    );
    expect(terminal?.methods[1]?.mode).toBe("request");
    expect(parsed?.imports.get("SessionId")).toBe("@deepseek-ai/dsh-session/types");
  });

  test("产物里没有 TYPERT_REMOTE 就返回 undefined（不是空对象）", () => {
    expect(readArtifactEndpoints("export const OTHER = 1;\n", "artifact.ts")).toBeUndefined();
  });

  test("TYPERT_REMOTE 没有初始化式：产物结构变了，要抛错而不是静默跳过", () => {
    expect(() =>
      readArtifactEndpoints("export declare const TYPERT_REMOTE: X;\n", "artifact.ts"),
    ).toThrow(/TYPERT_REMOTE 没有初始化式/u);
  });
});

/**
 * 一段源码 → 一份解析结果（用例里构造最小上游形状）。
 * @param path - 文件路径。
 * @param source - 源码。
 * @returns 解析结果。
 */
function parsedOf(path: string, source: string): ParsedFile {
  // oxlint-disable-next-line node/no-sync -- oxc-parser 只有同步入口（纯 CPU 解析，不碰 IO）
  return parseSync(path, source);
}

describe("组名两级来源：源码字面量优先，读不到再退回产物", () => {
  test('源码里有 `namespace: "terminal"` 字面量时用源码的', () => {
    const source = [
      "export class Terminal extends Service {",
      "  constructor(ctx: Context) {",
      '    super(ctx, "terminalController", { namespace: "terminal" })',
      "  }",
      "}",
    ].join("\n");
    expect(namespaceOf([parsedOf("terminal.ts", source)])).toBe("terminal");
  });

  test("源码里没有字面量（只写 @Remote）：退回产物里的 namespace", async () => {
    const dir = await mkdtemp(join(tmpdir(), "contract-generator-namespace-"));
    try {
      await mkdir(join(dir, "lib"), { recursive: true });
      await writeFile(join(dir, "lib", "typert.remote-client.ts"), ARTIFACT);
      const source = "@Remote() export class WebEndpoint {}\n";
      // 两级按序：先源码字面量（这里没有），再退回产物。
      expect(namespaceOf([parsedOf("web.ts", source)])).toBeUndefined();
      expect(await namespaceFromArtifact(dir)).toBe("terminal");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("产物也不在时返回 undefined（不猜）", async () => {
    const dir = await mkdtemp(join(tmpdir(), "contract-generator-namespace-missing-"));
    try {
      expect(await namespaceFromArtifact(dir)).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
