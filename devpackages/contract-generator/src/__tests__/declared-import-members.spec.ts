// 钉 `import("./x.ts").T` 型服务的**成员面**：路径解析到那个模块只是一步，成员还得真投影出来。
//
// 实测缺陷（本次修的那条）：声明里的路径写源码后缀（`./contract/sessions.ts`），而解析池读的是
// **声明树**（`target/dts/vendor/…`，文件全 `.d.ts`）。旧实现拿源码后缀去磁盘上读、又拿 `vendor/` 的包根做
// 「落在包外」的判据——两条都落空，于是**客户端契约静默变成空令牌**（9 份；`ISessions` 上游有 15 个成员）。
// 「静默」是关键：产物照样「编译得过」，消费方拿到的是一个只有注册名的空类。
import { access } from "node:fs/promises";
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
const upstreamRoot = join(repoRoot, "vendor", "deepseek-harness");

describe('`import("./x.ts")` 型服务：成员面照上游投影', () => {
  test("`sessions`（上游 `client:sessions`）不是空令牌", async () => {
    const artifacts = await generateContracts({
      upstreamRoot,
      owners: ["@morlay/dsh-session"],
      write: false,
    });
    const file = artifacts
      .flatMap((artifact) => artifact.files)
      .find((each) => each.path.endsWith("sessions.contract.client.ts"));
    expect(file, "`sessions` 的客户端契约要产出来").toBeDefined();
    const text = file?.text ?? "";
    expect(text).toContain('@Injectable({ name: "sessions" })');
    // 抽查三类成员（数据属性 / 带泛型的方法 / 普通方法）：空令牌这三类全缺。
    expect(text).toContain("abstract readonly list:");
    expect(text).toContain("abstract readonly searchResultLimit: number;");
    expect(text).toContain("abstract using<T>(");
    // 缺哪些成员一次列全（逐条 `expect` 只会报第一条缺的，看不出缺口大小）。
    const missing = [
      "retain",
      "retainInfo",
      "create",
      "scope",
      "scopeOf",
      "sessionOf",
      "binding",
    ].filter((member) => !text.includes("abstract " + member + "("));
    expect(missing, "这些成员要在契约面上").toEqual([]);
    expect(text, "空令牌的注释不该再出现").not.toContain("没有公开成员");
    // 整包生成要读上游全部相关包的声明树（几秒量级），默认 3s 不够。
  }, 60_000);
});
