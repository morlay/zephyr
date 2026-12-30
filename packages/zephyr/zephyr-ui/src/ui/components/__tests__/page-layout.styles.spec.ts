// 独立页面容器的样式契约（node 环境，读样式源）：把「52px 页头与窗口 chrome 同行 + 侧栏收起让位」、
// 「960px 居中列 + clamp 内距」、「滚动层 min-height: 0 + overflow-y: auto」、「状态态整屏居中」钉住——
// 几何本来只在浏览器里看，这条钉的是这些度量别再被删掉。

import { readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

const MODULE = new URL("../PageLayout.module.css", import.meta.url);

/** 取样式源里某条规则块的正文（`selector {` 到 `}`）。 */
function ruleOf(css: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`没有规则 ${selector}`);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

describe("独立页面容器的样式契约", () => {
  test("页面根占满 main 且自己不滚（滚动交给 .scroll）", async () => {
    const css = await readFile(MODULE, "utf8");
    const page = ruleOf(css, ".page");
    expect(page).toContain("width: 100%;");
    expect(page).toContain("height: 100%;");
    expect(page).toContain("min-height: 0;");
    expect(page).toContain("overflow: hidden;");
  });

  test("页头 52px 行（8px 上下内距 + 36px 内容行），标题 16/24/500", async () => {
    const css = await readFile(MODULE, "utf8");
    expect(ruleOf(css, ".bar")).toContain("padding: 8px 16px;");
    expect(ruleOf(css, ".barInner")).toContain("min-height: 36px;");
    const title = ruleOf(css, ".title");
    expect(title).toContain("font-size: 16px;");
    expect(title).toContain("line-height: 24px;");
    expect(title).toContain("font-weight: 500;");
  });

  test("滚动层能收缩并自己滚（min-height: 0 + overflow-y: auto + 贴右滚动条）", async () => {
    const css = await readFile(MODULE, "utf8");
    const scroll = ruleOf(css, ".scroll");
    expect(scroll).toContain("flex: 1 1 auto;");
    expect(scroll).toContain("min-height: 0;");
    expect(scroll).toContain("overflow-y: auto;");
    expect(scroll).toContain("scrollbar-gutter: stable;");
  });

  test("内容列：960px 上限 + clamp(24px,4vw,48px) 两侧内距 + 顶部 44px / 底部 48px（上游一级页面同款）", async () => {
    const css = await readFile(MODULE, "utf8");
    const content = ruleOf(css, ".content");
    expect(content).toContain("max-width: calc(960px + 2 * clamp(24px, 4vw, 48px));");
    expect(content).toContain("padding: 44px clamp(24px, 4vw, 48px) 48px;");
    expect(content).toContain("margin: 0 auto;");
  });

  test("工作区：左列 228px + 右列内容；页头让出 macOS 侧栏收起时的窗口按钮与前置控件", async () => {
    const css = await readFile(MODULE, "utf8");
    expect(ruleOf(css, ".workspace")).toContain("grid-template-columns: 228px minmax(0, 1fr);");
    expect(css).toContain(
      ':global([data-platform="darwin"]) :global([data-sidebar-collapsed]) .bar {',
    );
    expect(css).toContain("padding-inline-start: 168px;");
  });

  test("状态态整屏居中（吃掉剩下的高度）", async () => {
    const css = await readFile(MODULE, "utf8");
    const status = ruleOf(css, ".status");
    expect(status).toContain("flex: 1 1 auto;");
    expect(status).toContain("align-items: center;");
    expect(status).toContain("justify-content: center;");
  });
});
