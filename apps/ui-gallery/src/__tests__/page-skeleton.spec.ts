// 判据：页面骨架的 `<base href="/">` 在 `<meta charset>` 之后、任何 `<script>` 之前；
// 入口 script 仍是相对 src（dev / 构建期的两个改写函数按它认入口）。
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "@morlay/zephyr/testing";

/** 页面骨架（vite 的 root 就是 `src/client`，HTML 里写的是 `./app-boot.ts`）。 */
const PAGE = fileURLToPath(new URL("../client/index.html", import.meta.url));

describe("页面骨架 index.html", () => {
  test('`<base href="/">` 在 `<meta charset>` 之后、`<script>` 之前', async () => {
    const html = await readFile(PAGE, "utf8");
    const base = html.search(/<base\b[^>]*\bhref="\/"\s*\/?>/u);
    expect(base, '页面骨架缺 <base href="/">（相对 URL 会按当前文档解析）').toBeGreaterThan(-1);
    expect(base, "`<base>` 要排在 `<meta charset>` 之后").toBeGreaterThan(
      html.indexOf('<meta charset="utf-8"'),
    );
    expect(base, "`<base>` 要排在任何 `<script>` 之前").toBeLessThan(html.indexOf("<script"));
  });

  test("入口 script 仍是相对 src（两个改写函数按它认入口）", async () => {
    const html = await readFile(PAGE, "utf8");
    expect(html).toMatch(/<script\b[^>]*\btype="module"[^>]*\bsrc="\.\/app-boot\.ts"/u);
  });
});
