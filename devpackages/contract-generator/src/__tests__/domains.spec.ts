// 分域映射的自洽校验（`validateDomains`）：映射写错的地方要能被报出来，不能静默。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { DomainEntry } from "../domains.ts";
import { validateDomains, type ManifestEntry } from "../facts.ts";

/**
 * 造一个最小仓库（`upstreamRoot` 在 `<root>/vendor/deepseek-harness`，`isAgentExPackage` 靠 `.. / ..` 回溯到根）。
 * @param files - 相对仓库根的路径 → 内容。
 * @returns 上游根的绝对路径。
 */
async function makeRepo(files: Record<string, string> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "contract-generator-domains-"));
  const upstreamRoot = join(root, "vendor", "deepseek-harness");
  await mkdir(upstreamRoot, { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    await mkdir(join(full, ".."), { recursive: true });
    await writeFile(full, content);
  }
  return upstreamRoot;
}

const domainOf = (entry: DomainEntry): DomainEntry => entry;

describe("validateDomains：分域映射的误写必须报出来", () => {
  test("一个上游包映射两次：归属有歧义，报", async () => {
    const upstreamRoot = await makeRepo();
    try {
      const manifest: Record<string, ManifestEntry> = {
        "@deepseek-ai/x": { dir: "d/x", contextServices: { host: { svc: "X" } } },
      };
      const problems = await validateDomains(manifest, upstreamRoot, [
        domainOf({ upstream: "@deepseek-ai/x", owner: "@morlay/a" }),
        domainOf({ upstream: "@deepseek-ai/x", owner: "@morlay/b" }),
      ]);
      expect(problems).toEqual([
        { upstream: "@deepseek-ai/x", reason: "在映射里出现了两次（归属有歧义）" },
      ]);
    } finally {
      await rm(join(upstreamRoot, "..", ".."), { recursive: true, force: true });
    }
  });

  test("owner 落在 packages/agent-ex/ 下：扩展层不承载上游面，报", async () => {
    const upstreamRoot = await makeRepo({ "packages/agent-ex/foo/package.json": "{}\n" });
    try {
      const manifest: Record<string, ManifestEntry> = {
        "@deepseek-ai/x": { dir: "d/x", contextServices: { host: { svc: "X" } } },
      };
      const problems = await validateDomains(manifest, upstreamRoot, [
        domainOf({ upstream: "@deepseek-ai/x", owner: "@morlay/foo" }),
      ]);
      expect(problems).toHaveLength(1);
      expect(problems[0]?.upstream).toBe("@deepseek-ai/x");
      expect(problems[0]?.reason).toContain("在 packages/agent-ex/ 下");
    } finally {
      await rm(join(upstreamRoot, "..", ".."), { recursive: true, force: true });
    }
  });

  test("上游包不在 package-exports.json 里（拼错或改名了）：报", async () => {
    const upstreamRoot = await makeRepo();
    try {
      const problems = await validateDomains({}, upstreamRoot, [
        domainOf({ upstream: "@deepseek-ai/missing", owner: "@morlay/a" }),
      ]);
      expect(problems).toEqual([
        {
          upstream: "@deepseek-ai/missing",
          reason: "不在 package-exports.json 里（拼错了或上游改名了）",
        },
      ]);
    } finally {
      await rm(join(upstreamRoot, "..", ".."), { recursive: true, force: true });
    }
  });

  test("contractShapes 写 wrap 却没给 wrappedFields：报；配了就不报", async () => {
    const upstreamRoot = await makeRepo();
    try {
      const manifest: Record<string, ManifestEntry> = {
        "@deepseek-ai/x": { dir: "d/x", contextServices: { host: { svc: "X" } } },
      };
      const missing = await validateDomains(manifest, upstreamRoot, [
        domainOf({
          upstream: "@deepseek-ai/x",
          owner: "@morlay/a",
          contractShapes: { svc: "wrap" },
        }),
      ]);
      expect(missing).toEqual([
        {
          upstream: "@deepseek-ai/x",
          reason: "svc 声明了 wrap 但没给 wrappedFields.svc（包装字段名是人的命名决定，不猜）",
        },
      ]);
      const ok = await validateDomains(manifest, upstreamRoot, [
        domainOf({
          upstream: "@deepseek-ai/x",
          owner: "@morlay/a",
          contractShapes: { svc: "wrap" },
          wrappedFields: { svc: "things" },
        }),
      ]);
      expect(ok).toEqual([]);
    } finally {
      await rm(join(upstreamRoot, "..", ".."), { recursive: true, force: true });
    }
  });

  test("三个面都空的映射是多余的：报；有 interface Events 或 interface SlotMap 就不算多余", async () => {
    const upstreamRoot = await makeRepo({
      "vendor/deepseek-harness/d/events/src/index.ts": "export interface Events {}\n",
      "vendor/deepseek-harness/d/slots/src/index.ts":
        "declare module 'x' { interface SlotMap {} }\n",
    });
    try {
      const empty = await validateDomains(
        { "@deepseek-ai/empty": { dir: "d/empty" } },
        upstreamRoot,
        [domainOf({ upstream: "@deepseek-ai/empty", owner: "@morlay/a" })],
      );
      expect(empty).toEqual([
        {
          upstream: "@deepseek-ai/empty",
          reason:
            "三个面都空（contextServices / hasRemoteFace / interface Events 都没有，映射多余）",
        },
      ]);
      const hasEvents = await validateDomains(
        { "@deepseek-ai/events": { dir: "d/events" } },
        upstreamRoot,
        [domainOf({ upstream: "@deepseek-ai/events", owner: "@morlay/a" })],
      );
      expect(hasEvents).toEqual([]);
      const hasSlots = await validateDomains(
        { "@deepseek-ai/slots": { dir: "d/slots" } },
        upstreamRoot,
        [domainOf({ upstream: "@deepseek-ai/slots", owner: "@morlay/a" })],
      );
      expect(hasSlots).toEqual([]);
    } finally {
      await rm(join(upstreamRoot, "..", ".."), { recursive: true, force: true });
    }
  });

  test("反向校验：有契约面却没有 owner → 补 DOMAINS；UNOWNED 里的例外不报", async () => {
    const upstreamRoot = await makeRepo();
    try {
      const manifest: Record<string, ManifestEntry> = {
        "@deepseek-ai/leak": {
          dir: "d/leak",
          shape: "contract",
          contextServices: { host: { svc: "X" } },
        },
        "@deepseek-ai/dsh-session-telemetry": {
          dir: "d/t",
          shape: "contract",
          contextServices: { host: { svc: "T" } },
        },
      };
      const problems = await validateDomains(manifest, upstreamRoot, []);
      expect(problems).toEqual([
        {
          upstream: "@deepseek-ai/leak",
          reason:
            "有契约面（shape ∈ {contract, mixed} 且 contextServices 非空）但**没有 owner**——补 DOMAINS",
        },
      ]);
    } finally {
      await rm(join(upstreamRoot, "..", ".."), { recursive: true, force: true });
    }
  });
});
