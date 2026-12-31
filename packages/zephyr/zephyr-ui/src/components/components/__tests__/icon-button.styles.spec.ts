// 图标按钮的样式契约（node 环境，**读样式源按 token 名断言**——判据里不写具体色值，颜色一律是 our token）：
// 28×28 方形、图标 15px（照上游 `.action` 的几何）、颜色与同包 `Button` 的图标同档
// （`vars.color.semantic.content.primary`，不取 `content.tertiary`——那档混了 72% 透明、页面上偏淡）、
// hover 只加底（`background.neutral.hover`）不换字色。

import { readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** 读 `IconButton.css.ts` 的原文（不解析 token：断言写 token 名，不写具体色值）。 */
async function source(): Promise<string> {
  return await readFile(new URL("../IconButton.css.ts", import.meta.url), "utf8");
}

/** 去掉注释（只看代码：注释里提 token 名是说明文字，不算使用）。 */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
}

describe("图标按钮的样式契约", () => {
  test("方形 28×28、图标 15px（照上游 .action 的几何），圆角走 `radius.sm`", async () => {
    const css = await source();
    expect(css).toContain('width: "calc(28px + var(--dsh-content-font-delta, 0px))"');
    expect(css).toContain('height: "calc(28px + var(--dsh-content-font-delta, 0px))"');
    expect(css).toContain('justifyContent: "center"');
    expect(css).toContain("borderRadius: vars.radius.sm");
    // 图标尺寸由这一条 globalStyle 定（调用点传的 size 被它覆盖）。
    expect(css).toContain("svg");
    expect(css).toContain('width: "calc(15px + var(--dsh-content-font-delta, 0px))"');
  });

  test("颜色与普通按钮的图标同档：`content.primary` 这一 token（不是混了透明的 `content.tertiary`）", async () => {
    const css = withoutComments(await source());
    expect(css).toContain("color: vars.color.semantic.content.primary");
    expect(css).not.toContain("content.tertiary");
    // 没有任何裸颜色字面量：颜色只从 vars 来。
    expect(css).not.toMatch(/#[0-9a-f]{3,8}|rgba?\(/iu);
  });

  test("hover 只加底（`background.neutral.hover`）不换字色——与同包 `Button` 的 ghost hover 一致", async () => {
    const css = withoutComments(await source());
    const hover = css.slice(css.indexOf('"(hover: hover)"'), css.indexOf("variants:"));
    expect(hover).toContain("background: vars.color.semantic.background.neutral.hover");
    expect(hover).not.toContain("color:");
  });
});
