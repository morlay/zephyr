// 钉「承载者拿不到时，别直连本包没装的上游包」：写出去的说明符必须在本包里解析得到。
//
// 实测缺陷：`ui-conversation` 的签名引用了 `ImageAttachmentRef`，它的承载者 `@morlay/dsh-attachment`
// 契约面**没有转出**这个名字（只 import 来用），于是承载者那一支退回「直连上游子路径」，写出了
// `@deepseek-ai/dsh-attachment/types`——而 `@morlay/dsh-conversation` 只声明了承载者、没装那个上游包，
// 产物就是 TS2307（`just lint packages/agent` 直接红）。
//
// 判据用**文件系统**（包目录下 `node_modules/@deepseek-ai/<pkg>` 在不在），不用「package.json 声明了没」：
// pnpm 的解析面比 `dependencies` 宽（peer / dev / 传递链接都在），产物能不能编译由解析面决定。
import { access, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { generateContracts } from "../generate.ts";

/** 仓库根：从 cwd 往上找，不假设 cwd。 */
const repoRoot = await (async (): Promise<string> => {
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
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

describe("上游说明符要解析得到", () => {
  test("`@morlay/dsh-conversation` 的产物不写它没装的上游包（`dsh-attachment/types` 那次是 TS2307）", async () => {
    const artifacts = await generateContracts({
      upstreamRoot: join(repoRoot, "vendor", "deepseek-harness"),
      owners: ["@morlay/dsh-conversation"],
      write: false,
    });
    const packageDir = join(repoRoot, "packages", "agent", "dsh-conversation");
    const linked = new Set(
      await readdir(join(packageDir, "node_modules", "@deepseek-ai")).catch(() => [] as string[]),
    );
    const files = artifacts.flatMap((artifact) => artifact.files);
    const written = new Set<string>();
    for (const file of files) {
      for (const match of file.text.matchAll(/from\s+"@deepseek-ai\/([^/"]+)/gu)) {
        const name = match[1];
        if (name !== undefined) written.add(name);
      }
    }
    const missing = [...written].filter((name) => !linked.has(name)).sort();
    expect(missing, "这些上游包没装在 `@morlay/dsh-conversation` 里：写出去就是 TS2307").toEqual(
      [],
    );
    // **成员不消失，只是形状退回索引访问**：`ImageAttachmentRef` 拿不到出处时整条签名退回 `Parameters<…>`。
    const uiConversation = files.find((file) =>
      file.path.endsWith("ui-conversation.contract.client.ts"),
    );
    const text = uiConversation?.text ?? "";
    expect(text).toMatch(
      /abstract imageUrl\(\s*\.\.\.args: Parameters<UiConversation\["imageUrl"\]>\s*\)/u,
    );
    expect(text, "没装的说明符一个都不许出现").not.toContain("@deepseek-ai/dsh-attachment");
  }, 60_000);
});
