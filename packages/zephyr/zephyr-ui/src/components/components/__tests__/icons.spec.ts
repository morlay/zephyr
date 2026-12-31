// 图标判据（静态，node 环境读源码）：产品图标来自 `lucide-react`——源码就是正常的具名导入
// （`import { Search } from "lucide-react"`），打包链的**图标内联插件**按用到的符号把它展开成同文件内的定义
// （`zephyr-dev/src/cordis-assets/icon-inline.ts` 与 `devkit/src/build/icon-inline.ts` 同形）：
// dev 不产生逐图标请求、build 不出现 lucide 整包模块。
//
// 三条钉住：不再引用上游主题精灵的 `dsw-icon-*` 符号；lucide 只以**具名导入**出现（插件认的形态）；
// 调用点显式给 `size` / `strokeWidth={1.5}` / `aria-hidden="true"`（装饰性图标，不靠 lucide 的 24px / 2px 缺省）。

import { access, readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** 仓库根（本文件在 `packages/zephyr/zephyr-ui/src/components/components/__tests__/` 下）。 */
const REPO = new URL("../../../../../../../", import.meta.url);

/** 判据扫的源码树：本包、gallery、对话域与三个带图标的扩展包（图标调用点都在这些地方）。 */
const TREES = [
  "packages/zephyr/zephyr-ui/src",
  "apps/ui-gallery/src",
  "packages/agent/dsh-conversation/src",
  "packages/agent-ex/notifications/src",
  "packages/agent-ex/session-mode/src",
  "packages/agent-ex/session-rdb/src",
] as const;

/** 本文件自己（判据里写着要查的那些词，不算引用）。 */
const SELF = new URL(import.meta.url).pathname;

/** 一棵树下的源码文件（`.ts` / `.tsx`，相对仓库根的路径）。 */
async function sourceFilesOf(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(new URL(dir, REPO), { withFileTypes: true })) {
    const child = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...(await sourceFilesOf(child)));
    else if (/\.tsx?$/u.test(entry.name)) out.push(child);
  }
  return out;
}

/** 一棵树下的全部源（相对仓库根的路径 → 正文）。 */
async function allSourcesOf(dir: string): Promise<Array<[string, string]>> {
  return await Promise.all(
    (await sourceFilesOf(dir)).map(
      async (file) => [file, await readFile(new URL(file, REPO), "utf8")] as [string, string],
    ),
  );
}

describe("图标：lucide-react 具名导入（由打包链内联），不再有 `dsw-icon-*` 符号", () => {
  test("源码里 `dsw-icon-` 零命中（`<use href>` 与 `data-icon` 都算）", async () => {
    const hits: string[] = [];
    for (const tree of TREES) {
      for (const [file, source] of await allSourcesOf(tree)) {
        if (new URL(file, REPO).pathname === SELF) continue;
        if (source.includes("dsw-icon-")) hits.push(file);
      }
    }
    expect(hits, "符号引用要清零（图标几何与名字不再来自上游主题精灵）").toEqual([]);
  });

  test("lucide 只以具名导入出现（内联插件认的形态；没有子路径 / default / namespace 导入）", async () => {
    const bad: string[] = [];
    for (const tree of TREES) {
      for (const [file, source] of await allSourcesOf(tree)) {
        if (new URL(file, REPO).pathname === SELF) continue;
        // 子路径（`lucide-react/icons/check`）、default、namespace 这三类插件不展开（会退回整包）。
        if (/from\s+"lucide-react\//u.test(source)) bad.push(`${file}: 子路径导入`);
        if (/import\s+\w+\s*(?:,\s*\{[^}]*\})?\s*from\s+"lucide-react"/u.test(source)) {
          bad.push(`${file}: default 导入`);
        }
        if (/import\s+\*\s+as\s+\w+\s+from\s+"lucide-react"/u.test(source))
          bad.push(`${file}: namespace 导入`);
      }
    }
    expect(bad, "图标要从 lucide-react 具名导入（插件按这些名字内联）").toEqual([]);
  });

  test('每个图标调用点都显式给 size / strokeWidth={1.5} / aria-hidden="true"', async () => {
    const bad: string[] = [];
    for (const tree of TREES) {
      for (const [file, source] of await allSourcesOf(tree)) {
        // 判据只管生产面：测试里的渲染（含缺省 props 的用法）不受调用点约定约束。
        if (file.includes("/__tests__/")) continue;
        for (const matched of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"lucide-react"/gu)) {
          for (const raw of (matched[1] ?? "").split(",")) {
            const item = raw.trim();
            if (item === "" || /^type\s+/u.test(item)) continue;
            const local = /^(\w+)(?:\s+as\s+(\w+))?$/u.exec(item)?.[2] ?? item;
            const tag = new RegExp(`<${local}(?=[\\s/>])((?:(?!<)[\\s\\S])*?)/>`, "gu");
            for (const [, props = ""] of source.matchAll(tag)) {
              const ok =
                /\ssize=\{/u.test(props) &&
                /\sstrokeWidth=\{1\.5\}/u.test(props) &&
                /\saria-hidden="true"/u.test(props);
              if (!ok) bad.push(`${file}: <${local} … />`);
            }
          }
        }
      }
    }
    expect(bad, "调用点要显式给尺寸、描边档（统一 1.5）与 aria-hidden").toEqual([]);
  });

  test("本包不再有自维护的图标模块（`src/components/icons/icons.tsx` 不存在）", async () => {
    const gone = await access(
      new URL("packages/zephyr/zephyr-ui/src/components/icons/icons.tsx", REPO),
    ).then(
      () => false,
      () => true,
    );
    expect(gone, "图标就是 lucide 的组件（打包链内联），本包不维护第二套").toBe(true);
  });

  test("`lucide-react` 在 catalog 与本包 / 业务包的依赖里（源码 import 它）", async () => {
    const workspace = await readFile(new URL("pnpm-workspace.yaml", REPO), "utf8");
    expect(/^\s+lucide-react: \^/mu.test(workspace), "catalog 里有 lucide-react").toBe(true);
    const manifests = [
      "packages/zephyr/zephyr-ui/package.json",
      "packages/agent/dsh-conversation/package.json",
      "packages/agent-ex/notifications/package.json",
      "packages/agent-ex/session-mode/package.json",
      "packages/agent-ex/session-rdb/package.json",
    ];
    for (const manifest of manifests) {
      const text = await readFile(new URL(manifest, REPO), "utf8");
      expect(text, `${manifest} 的 dependencies 要声明 lucide-react`).toContain(
        '"lucide-react": "catalog:"',
      );
    }
  });
});
