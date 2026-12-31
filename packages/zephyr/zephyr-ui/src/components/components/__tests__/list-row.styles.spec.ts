// 列表行的样式契约（node 环境，读样式源）：把「行头三槽上下居中（行首勾选框 / 行尾动作与标题 + 摘要的中线对齐）」
// 与「行间分隔线由行自己画（第一行不画）」钉住。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { resolvedVanillaSource, styleBlockOf } from "./support/theme-source.ts";
import { tokenDefaultOf } from "../../../theme/defaults.ts";

/** 把 `var(--zui-*)` 换成主题里的默认值（尺度域单值；这里量的是 px）。 */
function resolveTokens(text: string): string {
  return text.replace(
    /var\((--zui-[a-z0-9-]+)\)/gu,
    (matched, name: string) => tokenDefaultOf(name) ?? matched,
  );
}

/** 读 `ListRow.css.ts` 并把 token 解析成实际值。 */
async function source(): Promise<string> {
  return resolveTokens(await resolvedVanillaSource("../ListRow.css.ts", import.meta.url));
}

describe("列表行的样式契约", () => {
  test("行头三槽上下居中（行首勾选框 / 行尾动作与标题 + 摘要的中线对齐）", async () => {
    const head = styleBlockOf(await source(), "listRowHeadStyle");
    expect(head).toContain('display: "flex"');
    expect(head).toContain('alignItems: "center"');
    expect(head).not.toContain("flex-start");
  });

  test("行自己画顶边分隔线（同一张卡片里的第一行不画）", async () => {
    const row = styleBlockOf(await source(), "listRowStyle");
    expect(row).toMatch(/borderBlockStart: [`"]1px solid /u);
    expect(row).toContain('"&:first-child"');
    expect(row).toContain("borderBlockStart: 0");
  });
});
