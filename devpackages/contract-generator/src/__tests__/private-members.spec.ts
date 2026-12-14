// 钉**契约成员面只含公开成员**：`private` / `protected`（含**构造函数参数属性**）不进契约。
//
// 为什么必须单独钉：这类泄漏**两条既有守卫都抓不到**——
//   · `AssertCoveredStrict` 走 `keyof`，而 `keyof` 排除 private → 守卫永远绿；
//   · `T["私有成员"]` 索引访问在 TS 里**合法**（`--strict` 实测通过）→ 产物也编得过。
// 于是它只能靠人读产物发现。实测泄漏 4 处（全部是 `constructor(private readonly …)`）：
//   `sidebarRightTabs.ctx` / `sidebarRight.tabs` / `sidebarRight.host` / `settingsForms.ownerContext` / `locale.bootstrap`。
// 其中 `sidebarRight` 最狠：我们实现类的 `private tabs` 是**句柄类型**，与契约要求的
// `readonly tabs: SidebarRightTabRegistry` 同名不同型——换过去同时报「私有成员不能实现抽象成员」+「类型不兼容」。
//
// 用例直接拿真实上游类做 fixture：合成夹具不会长出「私有构造参数属性」这种形态。
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { membersOf, parsePackage } from "../project.ts";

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
/** 上游包目录（相对上游根）。 */
const UPSTREAM = join(repoRoot, "vendor", "deepseek-harness", "packages");

describe("契约成员面：私有 / 受保护的构造参数属性不投影", () => {
  test("`SidebarRightTabRegistry`：`private readonly ctx` 不进成员面", async () => {
    const files = await parsePackage(join(UPSTREAM, "client/ui-sidebar-right"));
    const names = membersOf(files, "SidebarRightTabRegistry").map((member) => member.name);
    expect(names).not.toContain("ctx");
    // 公开成员一个都不许少（否则就是把「私有不进」做成「少读成员」）。
    expect(names.length).toBeGreaterThan(0);
  });

  test("`SidebarRightController`：`private readonly tabs` / `host` 不进成员面（同名不同型的那两个）", async () => {
    const files = await parsePackage(join(UPSTREAM, "client/ui-sidebar-right"));
    const names = membersOf(files, "SidebarRightController").map((member) => member.name);
    expect(names).not.toContain("tabs");
    expect(names).not.toContain("host");
    // 公开成员仍在（`openTabs` 是上游 `readonly openTabs: …`）。
    expect(names).toContain("openTabs");
  });

  test("`SettingsForms`：`private readonly ownerContext` 不进成员面", async () => {
    // `SettingsForms` 住 `settings/settings`（不是 `client/ui-settings`：那个包是同名 UI 的另一件事）。
    const files = await parsePackage(join(UPSTREAM, "settings/settings"));
    const names = membersOf(files, "SettingsForms").map((member) => member.name);
    expect(names).not.toContain("ownerContext");
    expect(names.length).toBeGreaterThan(0);
  });

  test("`LocaleRuntime`：`private readonly bootstrap` 不进成员面", async () => {
    const files = await parsePackage(join(UPSTREAM, "client/locale"));
    const names = membersOf(files, "LocaleRuntime").map((member) => member.name);
    expect(names).not.toContain("bootstrap");
    expect(names.length).toBeGreaterThan(0);
  });
});
