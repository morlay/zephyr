// 搜索条的样式契约（node 环境，读样式源）：把「一条（gap 8 / 不压缩）」、「框与 `Input` 外壳同一档
// （32px 高 / 0.5px 强描边 / radius.md / 控件底 / 聚焦换聚焦蓝）」、「`Input` 的裸档（不重复描边）」
// 与「框里的原生搜索叉不要」钉住——这些度量本来只在浏览器里看。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import {
  resolvedVanillaSource,
  styleBlockOf,
} from "../../../components/components/__tests__/support/theme-source.ts";
import { tokenDefaultOf } from "../../../theme/defaults.ts";

/** 把 `var(--zui-*)` 换成主题里的默认值（尺度域单值；这里量的是 px / 颜色）。 */
function resolveTokens(text: string): string {
  return text.replace(
    /var\((--zui-[a-z0-9-]+)\)/gu,
    (matched, name: string) => tokenDefaultOf(name) ?? matched,
  );
}

/** 读一份 `.css.ts` 源并把 token 解析成实际值（ui 面不引 `src/theme`，token 写的是变量名字符串）。 */
async function sourceOf(relative: string): Promise<string> {
  return resolveTokens(await resolvedVanillaSource(relative, import.meta.url));
}

describe("搜索条的样式契约", () => {
  test("一条：flex 行、align center、gap 8、不被压缩", async () => {
    const bar = styleBlockOf(await sourceOf("../SearchBar.css.ts"), "searchBarStyle");
    expect(bar).toContain('display: "flex"');
    expect(bar).toContain('alignItems: "center"');
    expect(bar).toContain('gap: "8px"');
    expect(bar).toContain('flex: "none"');
    expect(bar).toMatch(/minWidth:\s*0\b/u);
  });

  test("框：32px 高、8px 横内距、0.5px 强描边、radius.md、控件底，聚焦时描边换聚焦蓝", async () => {
    const box = styleBlockOf(await sourceOf("../SearchBar.css.ts"), "searchBoxStyle");
    expect(box).toContain('height: "32px"');
    expect(box).toContain('paddingInline: "8px"');
    expect(box).toMatch(/border: [`"]0\.5px solid /u);
    expect(box).toContain('borderRadius: "9px"');
    expect(box).toContain('background: "#');
    expect(box).toContain('"&:focus-within"');
    expect(box).toContain('borderColor: "#');
    expect(box).toContain('flex: "1 1 auto"');
    expect(box).toMatch(/minWidth:\s*0\b/u);
  });

  test("框外的动作：不收缩、贴右、gap 8；框里隐藏原生搜索叉", async () => {
    const css = await sourceOf("../SearchBar.css.ts");
    const actions = styleBlockOf(css, "searchActionsStyle");
    expect(actions).toContain('justifyContent: "flex-end"');
    expect(actions).toContain('flex: "none"');
    expect(actions).toContain('gap: "8px"');
    expect(css).toContain("input::-webkit-search-cancel-button");
    expect(css).toContain('display: "none"');
  });

  test("框的搭档：`Input` 的裸档不重复描边（无描边 / 无底 / 无内距，且吃掉剩下的宽）", async () => {
    const css = await sourceOf("../../../components/components/Input.css.ts");
    const bare = styleBlockOf(css, "inputWrapBareStyle");
    expect(bare).toContain("border: 0");
    expect(bare).toContain('background: "transparent"');
    expect(bare).toContain("paddingInline: 0");
    expect(bare).toContain('flex: "1 1 auto"');
    expect(bare).toMatch(/minWidth:\s*0\b/u);
    expect(bare).not.toContain("0.5px");
    // 默认档（不传 `bare`）仍是带描边的外壳：别的调用方不受影响。
    const wrap = styleBlockOf(css, "inputWrapStyle");
    expect(wrap).toMatch(/border: [`"]0\.5px solid /u);
  });
});
