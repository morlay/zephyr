// 判据：页面骨架的 `<base href="/">` 在 `<meta charset>` 之后、任何 `<script>` 之前。
//
// 为什么要有这条：上游 `ui-deliverables` 用**浏览器相对路径**（`fetch("api/present.host")`、
// `api/changes.summary?…`）。页面 URL 是 `/` 时它们恰好是 `/api/...`；路由化到 `/conversations/<id>`
// 后会按当前文档解析成 `/conversations/api/...`（用户报的 404）。`<base href="/">` 让所有相对 URL 按
// 站点根解析，浏览器行为回到与首页一致。
//
// 注入的地址不受它影响：dev 的 `replyPage` 把入口换成 `/_zephyr/@fs/<bootDir>/<entry>`、HMR 是
// `/_zephyr/@vite/client`；生产的 `writePage` 把入口换成 `/_zephyr/@modules/<app>@<ver>/client.js?v=…`
// ——都是绝对路径。**入口 script 必须保持相对 `src`**（两个改写函数都按「`type="module"` + 相对 src」
// 认它，改成绝对会让构建期抛「找不到本地入口 script」），所以那条也一起钉。
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "@morlay/zephyr/testing";

/** 页面骨架（vite 的 root 就是 `src/client`，HTML 里写的是 `./app-boot.ts`）。 */
const PAGE = fileURLToPath(new URL("../client/index.html", import.meta.url));

describe("页面骨架 index.html", () => {
  test('`<base href="/">` 在 `<meta charset>` 之后、`<script>` 之前', async () => {
    const html = await readFile(PAGE, "utf8");
    // 不绑写法：`<base href="/" />` 与 `<base href="/">` 都算。
    const base = html.search(/<base\b[^>]*\bhref="\/"\s*\/?>/u);
    expect(
      base,
      '页面骨架缺 <base href="/">（相对 URL 会按当前文档解析，深链页面上 api/... 拼错）',
    ).toBeGreaterThan(-1);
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
