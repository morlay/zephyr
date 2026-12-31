// 布局原语两档样式的契约（node 环境，读样式源）：`.fill` 在 flex 列容器里当子项时必须能收缩
// （`flex: 1 1 auto` + `min-height: 0`）——只写 `height: 100%` 时默认的 `min-height: auto` 等于内容最小高度，
// 内容一长这一层就被撑高，里面的滚动层没有可滚的高度（`main` 面板里长表单滚不动的那个坑就出在这里）。
// `overflow: hidden` 保证占满那一层自己不滚；`.scroll` 必须有 `min-height: 0` 与 `overflow-y: auto`。
// 几何本来只在浏览器里看；这条读样式源钉的是「两层配合的那两个属性别再被删掉」。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import {
  resolvedVanillaSource,
  styleBlockOf,
} from "../../components/__tests__/support/theme-source.ts";

/** 读 `layout.css.ts` 里一个 style 常量的块正文（`vars.*` 已解析成主题里的 px 值）。 */
async function blockOf(name: string): Promise<string> {
  const source = await resolvedVanillaSource("../layout.css.ts", import.meta.url);
  return styleBlockOf(source, name);
}

describe("布局原语的占满与滚动两档", () => {
  test(".fill 在 flex 列里能收缩（flex + min-height: 0），自己不滚", async () => {
    const block = await blockOf("fillStyle");
    expect(block).toContain('flex: "1 1 auto"');
    expect(block).toMatch(/minHeight:\s*0\b/u);
    expect(block).toContain('overflow: "hidden"');
  });

  test(".scroll 吃掉剩下的高度并自己滚（min-height: 0 + overflow-y: auto）", async () => {
    const block = await blockOf("scrollStyle");
    expect(block).toContain('flex: "1 1 auto"');
    expect(block).toMatch(/minHeight:\s*0\b/u);
    expect(block).toContain('overflowY: "auto"');
  });
});
