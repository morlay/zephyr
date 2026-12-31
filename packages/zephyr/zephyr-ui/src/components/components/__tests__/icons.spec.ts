// 图标判据（静态，node 环境读源码）：产品图标是本包的**内联 svg**（字形数据取自 lucide，几何在
// `components/icons/icons.tsx` 里），不再引用上游主题精灵的 `dsw-icon-*` 符号，也不再在运行时 import
// `lucide-react`（那会带出整包入口或逐图标的模块请求）。
// 另钉一条调用点约定：图标是装饰性的，每个调用点都显式给 `size` / `strokeWidth={1.5}` / `aria-hidden="true"`
// —— 尺寸与描边档不靠缺省（24px / 2px 描边与主题的 1px 细线不是一回事）。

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

/** 图标模块自己（它的文件头注释里写着下面要查的那些词）。 */
const ICONS_MODULE = new URL("packages/zephyr/zephyr-ui/src/components/icons/icons.tsx", REPO);

/** 图标模块的绝对路径（与扫描到的路径同形，用来比对）。 */
const ICONS_PATH = ICONS_MODULE.pathname;

/** 本文件自己（判据里写着要查的那串符号，不算引用）。 */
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

describe("图标：内联 svg（lucide 字形），不再有 `dsw-icon-*` 符号与 lucide 运行时依赖", () => {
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

  test("源码里有 import `lucide-react`（注释与判据本身不算）", async () => {
    const hits: string[] = [];
    for (const tree of TREES) {
      for (const [file, source] of await allSourcesOf(tree)) {
        const path = new URL(file, REPO).pathname;
        if (path === SELF) continue;
        if (/from\s+"lucide-react(?:\/[^"]*)?"/u.test(source)) hits.push(file);
      }
    }
    expect(hits, "图标数据内联在本包：运行时不依赖 lucide，也不产生逐图标的模块请求").toEqual([]);
  });

  test("图标模块在 `components/icons/icons.tsx`（字形数据内联，不是 `<use>` 引符号）", async () => {
    const source = await readFile(ICONS_MODULE, "utf8");
    expect(source, "内联的是 lucide 的 iconNode（`[tag, attrs][]`）").toContain(
      "createElement(tag",
    );
    expect(source, "svg 外壳自己画").toContain('viewBox="0 0 24 24"');
    expect(source, "不再有 <use> 引外部符号").not.toContain("<use ");
  });

  test('每个图标调用点都显式给 size / strokeWidth={1.5} / aria-hidden="true"', async () => {
    const module = await readFile(ICONS_MODULE, "utf8");
    const names = [...module.matchAll(/^export const (\w+) = iconOf\(/gmu)].map(([, name]) => name);
    expect(names.length, "图标模块导出的字形数").toBeGreaterThan(0);
    const bad: string[] = [];
    for (const tree of TREES) {
      for (const [file, source] of await allSourcesOf(tree)) {
        // 判据只管生产面：测试里的渲染（含缺省 props 的用法）不受调用点约定约束。
        if (file.includes("/__tests__/") || new URL(file, REPO).pathname === ICONS_PATH) continue;
        for (const name of names) {
          const tag = new RegExp(`<${name}(?=[\\s/>])((?:(?!<)[\\s\\S])*?)/>`, "gu");
          for (const [, props = ""] of source.matchAll(tag)) {
            const ok =
              /\ssize=\{/u.test(props) &&
              /\sstrokeWidth=\{1\.5\}/u.test(props) &&
              /\saria-hidden="true"/u.test(props);
            if (!ok) bad.push(`${file}: <${name} … />`);
          }
        }
      }
    }
    expect(bad, "调用点要显式给尺寸、描边档（统一 1.5）与 aria-hidden").toEqual([]);
  });

  test("`lucide-react` 不再出现在任何清单里（依赖面不留这条）", async () => {
    const manifests = [
      "pnpm-workspace.yaml",
      "packages/zephyr/zephyr-ui/package.json",
      "packages/agent/dsh-conversation/package.json",
      "packages/agent-ex/notifications/package.json",
      "packages/agent-ex/session-mode/package.json",
      "packages/agent-ex/session-rdb/package.json",
    ];
    for (const manifest of manifests) {
      const text = await readFile(new URL(manifest, REPO), "utf8");
      expect(text.includes("lucide-react"), `${manifest} 不该声明 lucide-react`).toBe(false);
    }
    // 反向锚：判据不是空转——清单文件读得到、路径写对了。
    await expect(access(new URL("pnpm-workspace.yaml", REPO))).resolves.toBeUndefined();
  });
});
