// 判据（gallery 自己的两张样式表）：token 只走 our 变量名（`--zui-*`，都在 `@morlay/zephyr-ui/theme` 的目录里）、
// 没有上游 `--dsw-*`、不写颜色字面量（颜色只能是 `var(--zui-*)` / `transparent` / `currentColor` / `color-mix`）。
import { readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { THEME_TOKENS } from "@morlay/zephyr-ui/theme";

/** gallery 的样式表（`src/client/gallery/**` 下的 `*.css.ts`）。 */
const GALLERY = new URL("../../", import.meta.url);

/** 去掉注释（判据只看代码）。 */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//gu, " ").replace(/\/\/.*$/gmu, " ");
}

/** 递归收集 gallery 下的 `*.css.ts`。 */
async function styleSources(dir: URL): Promise<readonly URL[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: URL[] = [];
  for (const entry of entries) {
    const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
    if (entry.isDirectory()) out.push(...(await styleSources(child)));
    else if (entry.name.endsWith(".css.ts")) out.push(child);
  }
  return out;
}

describe("gallery 的样式表（*.css.ts）", () => {
  test("token 只走 our 变量名：每个 --zui-* 都在主题目录里、没有 --dsw-*、不写颜色字面量", async () => {
    const known = new Set(THEME_TOKENS.map((token) => token.name));
    const files = await styleSources(GALLERY);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = withoutComments(await readFile(file, "utf8"));
      for (const matched of text.matchAll(/--zui-[a-z0-9-]+[a-z0-9]/gu)) {
        expect(known.has(matched[0]), `${file.pathname} 的 ${matched[0]} 不在主题目录里`).toBe(
          true,
        );
      }
      expect(text.includes("--dsw-"), `${file.pathname} 出现了 --dsw-*`).toBe(false);
      expect(text, `${file.pathname} 写了十六进制颜色`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/u);
      expect(text, `${file.pathname} 写了 rgb()/hsl() 颜色`).not.toMatch(/\b(?:rgba?|hsla?)\(/u);
    }
  });
});
