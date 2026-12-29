// 布局原语两档样式的契约（node 环境，读样式源）：
// `.fill` 在 flex 列容器里当子项时必须能收缩（`flex: 1 1 auto` + `min-height: 0`）——只写 `height: 100%`
// 时默认的 `min-height: auto` 等于内容最小高度，内容一长这一层就被撑高，里面的 `.scroll` 没有可滚的高度
// （`main` 面板里长表单滚不动的那个坑就出在这里）。`overflow: hidden` 保证占满那一层自己不滚。
// `.scroll` 必须有 `min-height: 0` 与 `overflow-y: auto`（flex 子项默认 `min-height: auto` 不缩不滚）。
// 几何本来只在浏览器里看；这条读样式源钉的是「两层配合的那两个属性别再被删掉」。

import { readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** 取样式源里某条规则块的正文（`selector {` 到 `}`）。 */
async function ruleOf(selector: string): Promise<string> {
  const css = await readFile(new URL("../layout.module.css", import.meta.url), "utf8");
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`没有规则 ${selector}`);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

describe("布局原语的占满与滚动两档", () => {
  test(".fill 在 flex 列里能收缩（flex + min-height: 0），自己不滚", async () => {
    const rule = await ruleOf(".fill");
    expect(rule).toContain("flex: 1 1 auto;");
    expect(rule).toContain("min-height: 0;");
    expect(rule).toContain("overflow: hidden;");
  });

  test(".scroll 吃掉剩下的高度并自己滚（min-height: 0 + overflow-y: auto）", async () => {
    const rule = await ruleOf(".scroll");
    expect(rule).toContain("flex: 1 1 auto;");
    expect(rule).toContain("min-height: 0;");
    expect(rule).toContain("overflow-y: auto;");
  });
});
