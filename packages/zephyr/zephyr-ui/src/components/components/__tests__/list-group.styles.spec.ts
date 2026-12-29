// 列表分组的样式契约（node 环境，读样式源）：`.group` 有 `overflow: hidden`（圆角裁切），所以它作为
// flex 列（滚动区 `Stack scroll`）的子项时**必须 `flex: none`**——按 CSS 规范，`overflow` 非 `visible` 的 flex
// 子项自动最小尺寸是 0，会被收缩到容器高度、把组里的长内容裁掉，外层滚动区反而滚不动（真机症状：
// 通知面板展开长表单被截断、滚不到底）。几何本来只在浏览器里看；这条钉的是那个防压缩属性别再被删掉。

import { readFile } from "node:fs/promises";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** 取样式源里某条规则块的正文（`selector {` 到 `}`）。 */
async function ruleOf(selector: string): Promise<string> {
  const css = await readFile(new URL("../ListGroup.module.css", import.meta.url), "utf8");
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`没有规则 ${selector}`);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

describe("列表分组的滚动契约", () => {
  test(".group 在滚动区里不参与 flex 收缩（flex: none），圆角裁切不吞掉组内的长内容", async () => {
    const rule = await ruleOf(".group");
    expect(rule).toContain("overflow: hidden;");
    expect(rule).toContain("flex: none;");
  });
});
