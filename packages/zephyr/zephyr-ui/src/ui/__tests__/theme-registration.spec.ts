// 判据：**主题样式注册点唯一** —— `theme/theme.css.ts`（`--zui-*` 浅 / 深两套值的唯一产出，模块求值即注入）
// 只许被两处引：
//   1. `theme/index.ts`（转出 `vars`，`@morlay/zephyr-ui/theme` 出口契约的一部分）；
//   2. `ui/index.ts`（UI 面出口的副作用 import：**注册一次**，装 `provideUi()` / `provideClientChain()` 的应用都带上）。
// 其它生产源码（组件 `.css.ts`、`src/ui/**`）只从 `theme/tokens.ts` 取契约；不许新增第二处注册点
// （重复求值 / 两套注入点），也不许把 `@morlay/zephyr-ui/theme` 拉进别的生产模块（那是绕过注册点的第二条路）。
//
// 咬的缺陷：`zephyr-custom` 的 client 清单只引 `@morlay/zephyr-ui/ui` 的两个符号，没有一处引主题 →
// `theme.css.ts` 从未被求值 → 页面 `--zui-*` 全未定义、组件样式不完整（"zui 的 theme 需要有地方注册一次"）。
import { readdir, readFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** 本包 `src/` 目录（判据扫描根）。 */
const SRC = resolve(import.meta.dirname, "../..");
/** 主题样式源码（`--zui-*` 两套全局主题的唯一产出）。 */
const THEME_CSS = resolve(SRC, "theme/theme.css.ts");
/** `@morlay/zephyr-ui/theme` 出口（转出 `vars`：引入即求值）。 */
const THEME_EXIT = resolve(SRC, "theme/index.ts");

/** 非生产目录（用例 / 示例 / 测试面：它们装整应用或做展示，可以引主题）。 */
const NON_PRODUCTION = new Set(["__tests__", "__examples__", "testing"]);

/**
 * 递归收集本包 `src/` 下的生产源码（`.ts` / `.tsx`，排除用例与示例）。
 * @param dir - 起始目录（绝对路径）。
 * @returns 源码文件的绝对路径。
 */
async function productionSourcesOf(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: string[] = [];
  for (const entry of entries) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      if (NON_PRODUCTION.has(entry.name)) continue;
      out.push(...(await productionSourcesOf(path)));
      continue;
    }
    if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(path);
  }
  return out;
}

/**
 * 一段源码里所有 import / export-from 的模块说明符（裸副作用 import 也算）。
 * @param text - 源码文本。
 * @returns 说明符列表。
 */
function specifiersOf(text: string): string[] {
  const out: string[] = [];
  for (const matched of text.matchAll(/\bfrom\s+["']([^"']+)["']/gu)) out.push(matched[1] ?? "");
  for (const matched of text.matchAll(/^\s*import\s+["']([^"']+)["']/gmu)) {
    out.push(matched[1] ?? "");
  }
  return out;
}

/**
 * 说明符解析到的本包文件（只看相对路径与本包自引的 `/theme` 出口）。
 * @param file - 源文件绝对路径。
 * @param spec - 模块说明符。
 * @returns 目标文件的绝对路径；不是本包路径时 `undefined`。
 */
function targetOf(file: string, spec: string): string | undefined {
  if (spec.startsWith(".")) return resolve(dirname(file), spec);
  if (spec === "@morlay/zephyr-ui/theme") return THEME_EXIT;
  if (spec === "@morlay/zephyr-ui/ui") return resolve(SRC, "ui/index.ts");
  return undefined;
}

/**
 * 一处「触达主题样式」的边：引到 `theme.css.ts`（求值即注入），或引到 `theme/index.ts`（出口同样求值它）。
 * @param from - 源文件绝对路径。
 * @param to - 目标文件绝对路径。
 * @returns 相对 `src/` 的「源 => 目标」读数；不触达时 `undefined`。
 */
function themeEdgeOf(from: string, to: string): string | undefined {
  if (to !== THEME_CSS && to !== THEME_EXIT) return undefined;
  const label = (path: string): string => relative(SRC, path).split(sep).join("/");
  return `${label(from)} => ${label(to)}`;
}

describe("主题样式注册点唯一（theme.css.ts 只被 theme 出口与 UI 面出口引）", () => {
  test("触达 theme.css.ts 的生产 import 恰好两条：theme/index.ts（转出 vars）与 ui/index.ts（注册一次）", async () => {
    const files = await productionSourcesOf(SRC);
    expect(files.length).toBeGreaterThan(0);
    const edges: string[] = [];
    for (const file of files) {
      const text = await readFile(file, "utf8");
      for (const spec of specifiersOf(text)) {
        const target = targetOf(file, spec);
        if (target === undefined) continue;
        const edge = themeEdgeOf(file, target);
        if (edge !== undefined) edges.push(edge);
      }
    }
    expect(
      edges.sort(),
      "主题样式的触达边不对：注册点只许 ui/index.ts 一处（加 theme/index.ts 的出口转出）",
    ).toEqual(["theme/index.ts => theme/theme.css.ts", "ui/index.ts => theme/theme.css.ts"]);
  });

  test("注册点是 UI 面出口的副作用 import（模块求值即注入，不依赖使用）", async () => {
    const text = await readFile(resolve(SRC, "ui/index.ts"), "utf8");
    expect(text).toMatch(/^import\s+["']\.\.\/theme\/theme\.css\.ts["'];$/mu);
  });

  // node 环境安全：`.css.ts` 产物的注入块有 `typeof document !== "undefined"` 守卫，所以 Node 侧 import 装配面出口
  // （宿主 / 构建期用例 / 服务端渲染）不会因为注册的样式模块炸。
  test("node 环境 import 装配面出口不炸（样式注入有 document 守卫）", async () => {
    expect(typeof document, "node project 里不该有 document").toBe("undefined");
    const mod = await import("../index.ts");
    expect(typeof mod.provideUi).toBe("function");
    // 超时放宽：import 的是整个 UI 面出口（组件 + 上游 client 包），并发跑测试时加载要几秒。
  }, 60_000);

  test("装配入口（ui/provide.ts）不自己引主题：它经面出口注册（src/ui 面不许跨面引 src/theme）", async () => {
    const file = resolve(SRC, "ui/provide.ts");
    const text = await readFile(file, "utf8");
    const reachesTheme = specifiersOf(text)
      .map((spec) => targetOf(file, spec))
      .filter((target) => target === THEME_CSS || target === THEME_EXIT);
    expect(reachesTheme).toEqual([]);
  });
});
