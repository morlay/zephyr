// 列表头的样式契约（node 环境，读样式源）：把「一行两端分布（左 select、右 filters + actions）」、「右侧组
// 吃剩下的宽并贴右（没有 select 时左起）」、「`children` 另起一行（列、gap 12）」钉住。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import {
  resolvedVanillaSource,
  styleBlockOf,
} from "../../../components/components/__tests__/support/theme-source.ts";
import { tokenDefaultOf } from "../../../theme/defaults.ts";

/** 把 `var(--zui-*)` 换成主题里的默认值（尺度域单值；这里量的是 px）。 */
function resolveTokens(text: string): string {
  return text.replace(
    /var\((--zui-[a-z0-9-]+)\)/gu,
    (matched, name: string) => tokenDefaultOf(name) ?? matched,
  );
}

/** 读 `ListHeader.css.ts` 并把 token 解析成实际值。 */
async function source(): Promise<string> {
  return resolveTokens(await resolvedVanillaSource("../ListHeader.css.ts", import.meta.url));
}

describe("列表头的样式契约", () => {
  test("整块：一列（第一行 + 可选的 children 行），gap 12", async () => {
    const root = styleBlockOf(await source(), "listHeaderStyle");
    expect(root).toContain('display: "flex"');
    expect(root).toContain('flexDirection: "column"');
    expect(root).toContain('gap: "12px"');
    expect(root).toMatch(/minWidth:\s*0\b/u);
  });

  test("第一行：可换行、align center、两端分布（左 select，右 filters + actions）", async () => {
    const row = styleBlockOf(await source(), "listHeaderRowStyle");
    expect(row).toContain('display: "flex"');
    expect(row).toContain('flexWrap: "wrap"');
    expect(row).toContain('alignItems: "center"');
    expect(row).toContain('justifyContent: "space-between"');
    expect(row).toContain('gap: "12px"');
    // 行高钉在控件那一档（32）：筛选器 ↔ 批量动作两态切换不跳。
    expect(row).toContain("minHeight: 32");
  });

  test("左格：不收缩、内部 gap 12；`select` 那一格内部 gap 8（全选与已选计数同一格）", async () => {
    const css = await source();
    const leading = styleBlockOf(css, "listHeaderLeadingStyle");
    expect(leading).toContain('display: "flex"');
    expect(leading).toContain('flexWrap: "wrap"');
    expect(leading).toContain('alignItems: "center"');
    expect(leading).toContain('gap: "12px"');
    expect(leading).toContain('flex: "none"');
    const select = styleBlockOf(css, "listHeaderSelectStyle");
    expect(select).toContain('display: "flex"');
    expect(select).toContain('alignItems: "center"');
    expect(select).toContain('gap: "8px"');
  });

  test("右侧组：吃剩下的宽并贴右；没有 select 时靠左（筛选器一排左起）", async () => {
    const css = await source();
    const trailing = styleBlockOf(css, "listHeaderTrailingStyle");
    expect(trailing).toContain('display: "flex"');
    expect(trailing).toContain('flexWrap: "wrap"');
    expect(trailing).toContain('alignItems: "center"');
    expect(trailing).toContain('justifyContent: "flex-end"');
    expect(trailing).toContain('gap: "12px"');
    expect(trailing).toContain('flex: "1 1 auto"');
    expect(styleBlockOf(css, "listHeaderTrailingStartStyle")).toContain(
      'justifyContent: "flex-start"',
    );
  });

  test("children 那一行：另起一行（列、gap 12）", async () => {
    const body = styleBlockOf(await source(), "listHeaderBodyStyle");
    expect(body).toContain('display: "flex"');
    expect(body).toContain('flexDirection: "column"');
    expect(body).toContain('gap: "12px"');
    expect(body).toMatch(/minWidth:\s*0\b/u);
  });
});
