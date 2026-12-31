// 判据：client 半（`bundleClientFactory` 与 `bundleClientLibrary`）也挂 `.css.ts`（vanilla-extract）与
// 图标包（`lucide-react` / `simple-icons`）内联——与 host 链（`compile.ts` 的 `hostBuildOptions`）、
// dev / 联邦链（`serve-vite.ts` / `federation/bundle.ts`）同源。
//
// 漏挂的表现（dsh 容器 boot 报的错）：产物里留着未编译的 `style()` 运行时调用，执行即抛
// «Styles were unable to be assigned to a file»；图标包整包被内联（client.cjs 十几 MB）。
import { access, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { Window } from "happy-dom";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { bundleClientFactory, bundleClientLibrary } from "../cordis-client.ts";

const PLUGIN_ID = "@local/devkit-transform-fixture";

// 夹具：一条 `.css.ts` 局部样式 + 一个 lucide 具名图标。
const STYLE_SOURCE = [
  'import { style } from "@vanilla-extract/css";',
  'export const box = style({ color: "red", paddingTop: 8 });',
  "",
].join("\n");

const FIXTURE_ENTRY = [
  'import { box } from "./style.css.ts";',
  'import { Search } from "lucide-react";',
  "export const probe = { box, Search };",
  "",
].join("\n");

/** 节点全局里 happy-dom 的 Window 没提供的那些（产物里常见：编码、URL、事件）。 */
const NODE_GLOBALS = [
  "TextEncoder",
  "TextDecoder",
  "URL",
  "URLSearchParams",
  "atob",
  "btoa",
  "crypto",
  "structuredClone",
  "performance",
  "Event",
  "CustomEvent",
  "EventTarget",
  "AbortController",
  "AbortSignal",
  "Blob",
  "File",
  "FormData",
  "Headers",
  "Request",
  "Response",
] as const;

/** 从起点向上找仓库根（`pnpm-workspace.yaml` 所在处）。 */
async function repoRootOf(start: string): Promise<string> {
  let dir = start;
  for (;;) {
    const found = await access(join(dir, "pnpm-workspace.yaml")).then(
      () => true,
      () => false,
    );
    if (found) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error("找不到仓库根（pnpm-workspace.yaml）：" + start);
    dir = parent;
  }
}

/**
 * 建一份 fixture 目录（用完删）：`.css.ts` + 图标入口 + `node_modules/lucide-react` 的链接。
 *
 * 链接是给 `iconInlinePlugin` 的解析基准（`findPackageJSON` 按被处理文件向上找）：夹具在 `.tmp/` 下，
 * 向上到仓库根没有提升的 `lucide-react`（它在 `zephyr-ui` 的 `node_modules` 里，pnpm 严格树）。
 * 这条链接也保证**反证时**（漏挂插件）构建仍能完成、产物里出现整包 lucide-react，而不是「解析不到」
 * 的另一种红。
 */
async function fixtureOf(): Promise<string> {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "devkit-transform-")));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const lucidePackage = await realpath(
    join(
      await repoRootOf(import.meta.dirname),
      "packages/zephyr/zephyr-ui/node_modules/lucide-react",
    ),
  );
  await mkdir(join(directory, "node_modules"), { recursive: true });
  await symlink(lucidePackage, join(directory, "node_modules", "lucide-react"), "dir");
  await writeFile(join(directory, "package.json"), JSON.stringify({ name: PLUGIN_ID }) + "\n");
  await writeFile(join(directory, "style.css.ts"), STYLE_SOURCE);
  await writeFile(join(directory, "entry.ts"), FIXTURE_ENTRY);
  return directory;
}

/** 两条链共同的断言：`.css.ts` 已编译、图标包没有整包/运行时。 */
function expectCompiled(code: string): void {
  // vanilla-extract：类名与内联注入在，未编译的运行时错误模板不在（漏挂时它会随 `@vanilla-extract/css` 内联进来）。
  expect(code).toMatch(/style_box__[a-z0-9]+/u);
  expect(code).toContain("data-plugin-css");
  expect(code).not.toContain("Styles were unable to be assigned");
  // 图标：内联工厂（`lucide-` 类前缀 + 图标的 path 数据）在，lucide 包的 import 与 React.forwardRef 实现不在。
  expect(code).not.toContain("lucide-react");
  expect(code).toContain("lucide-");
  expect(code).toContain("m21 21-4.34-4.34");
  expect(code).not.toContain("forwardRef");
}

describe("client 半的 vanilla-extract 与图标内联", () => {
  test("bundleClientFactory：`.css.ts` 编译成注入语句、lucide 图标按需内联", async () => {
    const directory = await fixtureOf();
    const code = await bundleClientFactory({ name: PLUGIN_ID, entry: join(directory, "entry.ts") });
    expectCompiled(code);
  });

  test("bundleClientLibrary：同源的 `.css.ts` 编译与图标内联", async () => {
    const directory = await fixtureOf();
    const code = await bundleClientLibrary({ name: PLUGIN_ID, entry: join(directory, "entry.ts") });
    expectCompiled(code);
  });

  test("工厂执行不抛（happy-dom），`.css.ts` 的编译产物注入成 <style data-plugin-css>", async () => {
    const directory = await fixtureOf();
    const code = await bundleClientFactory({ name: PLUGIN_ID, entry: join(directory, "entry.ts") });
    const window = new Window({ url: "http://localhost/" });
    const registered: { id: string; factory: (require: (id: string) => unknown) => unknown }[] = [];
    Reflect.set(window, "__ModuleLoader__", {
      load: (entry: (typeof registered)[number]) => registered.push(entry),
    });
    const sandbox: Record<string, unknown> = {
      window,
      document: window.document,
      navigator: window.navigator,
      location: window.location,
      HTMLElement: window.HTMLElement,
      customElements: window.customElements,
      MutationObserver: window.MutationObserver,
      matchMedia: (query: string) => window.matchMedia(query),
    };
    for (const name of NODE_GLOBALS) sandbox[name] = Reflect.get(globalThis, name);
    runInContext(code, createContext(sandbox), { filename: "client.cjs" });
    expect(registered).toHaveLength(1);
    const entry = registered[0];
    if (entry === undefined) throw new Error("expected 1 registration");
    // react 是 baseline（模块表键）：工厂里的 `require("react")` 拿到平台的 react。
    expect(() => entry.factory(() => ({ createElement: () => null }))).not.toThrow();
    const tag = window.document.querySelector(
      'style[data-plugin-css="@local/devkit-transform-fixture/style.css.ts"]',
    );
    expect(tag).not.toBeNull();
    expect(tag?.getAttribute("data-plugin")).toBe(PLUGIN_ID);
    expect(tag?.textContent).toMatch(/\.style_box__[a-z0-9]+\{color:red;padding-top:8px\}/u);
  });
});
