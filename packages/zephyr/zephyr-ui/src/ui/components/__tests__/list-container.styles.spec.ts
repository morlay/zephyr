// 列表页骨架的样式契约（node 环境，读样式源）：把「整体是一张卡片（描边 + 圆角 + 裁切）」、「顶区是浅灰工具区、
// 底区是分页条（各有分隔线）」、「滚动区是**唯一**滚动层，卡片里行紧贴（gap 0）」、「状态态在滚动区里居中」、
// 「卡片里的 `ListGroup` 不重复卡片底盘」钉住——几何与卡片外观本来只在浏览器里看，这条钉的是这些度量别再被删掉。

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

/** 读 `ListContainer.css.ts`。 */
async function source(): Promise<string> {
  return await sourceOf("../ListContainer.css.ts");
}

/** 一块样式里的底色值（`background: "#…"`）。 */
function backgroundOf(block: string): string | undefined {
  return /background: "(#[0-9a-fA-F]{3,8}|transparent)"/u.exec(block)?.[1];
}

describe("列表页骨架的样式契约", () => {
  test("根 = 卡片：吃高度的 flex 列（gap 0）+ 1px 描边 + 12px 圆角 + base 底 + 裁切，自己不滚", async () => {
    const root = styleBlockOf(await source(), "rootStyle");
    expect(root).toContain('display: "flex"');
    expect(root).toContain('flexDirection: "column"');
    expect(root).toContain("gap: 0");
    expect(root).toContain('flex: "1 1 auto"');
    expect(root).toMatch(/minHeight:\s*0\b/u);
    expect(root).toMatch(/minWidth:\s*0\b/u);
    expect(root).toContain('boxSizing: "border-box"');
    expect(root).toContain('border: "1px solid ');
    expect(root).toContain('borderRadius: "12px"');
    expect(backgroundOf(root)).toBeDefined();
    expect(backgroundOf(root)).not.toBe("transparent");
    // 卡片裁切（顶区 / 底区跟着圆角走）；滚动不归根（归滚动区）。
    expect(root).toContain('overflow: "hidden"');
    expect(root).not.toContain("overflowY");
  });

  test("顶区 = 卡片头部（浅灰工具区）：12 / 16 内距 + 浅灰底 + 底边分隔线 + 不压缩", async () => {
    const css = await source();
    const root = styleBlockOf(css, "rootStyle");
    const header = styleBlockOf(css, "headerStyle");
    expect(header).toContain('display: "flex"');
    expect(header).toContain('flexDirection: "column"');
    expect(header).toContain('gap: "12px"');
    expect(header).toContain('flex: "none"');
    expect(header).toMatch(/minWidth:\s*0\b/u);
    expect(header).toContain('padding: "12px 16px"');
    expect(header).toContain('borderBottom: "1px solid ');
    // 浅灰底（`background.subtle`）：与卡片的 base 底不是同一档。
    expect(backgroundOf(header)).toBeDefined();
    expect(backgroundOf(header)).not.toBe("transparent");
    expect(backgroundOf(header)).not.toBe(backgroundOf(root));
  });

  test("滚动区：唯一滚动层（能收缩并自己滚）；卡片里行紧贴（gap 0）", async () => {
    const scroll = styleBlockOf(await source(), "scrollStyle");
    expect(scroll).toContain('display: "flex"');
    expect(scroll).toContain('flexDirection: "column"');
    expect(scroll).toContain("gap: 0");
    expect(scroll).toContain('flex: "1 1 auto"');
    expect(scroll).toMatch(/minHeight:\s*0\b/u);
    expect(scroll).toContain('overflowY: "auto"');
  });

  test("唯一滚动层：其余三块都不带 overflow-y（根只有裁切的 hidden）", async () => {
    const css = await source();
    expect(styleBlockOf(css, "scrollStyle")).toContain('overflowY: "auto"');
    expect(styleBlockOf(css, "rootStyle")).not.toContain("overflowY");
    for (const name of ["headerStyle", "footerStyle", "statusStyle"]) {
      expect(styleBlockOf(css, name)).not.toContain("overflow");
    }
    expect(css).toContain('overflow: "hidden"');
  });

  test("底区 = 卡片底（分页）：8 / 16 内距 + 顶边分隔线 + base 底 + 不压缩", async () => {
    const css = await source();
    const root = styleBlockOf(css, "rootStyle");
    const footer = styleBlockOf(css, "footerStyle");
    expect(footer).toContain('display: "flex"');
    expect(footer).toContain('flexDirection: "column"');
    expect(footer).toContain('gap: "8px"');
    expect(footer).toContain('flex: "none"');
    expect(footer).toMatch(/minWidth:\s*0\b/u);
    expect(footer).toContain('padding: "8px 16px"');
    expect(footer).toContain('borderTop: "1px solid ');
    expect(backgroundOf(footer)).toBe(backgroundOf(root));
  });

  test("状态态：在滚动区里居中 + 上下 24，自己不画边框 / 底色", async () => {
    const status = styleBlockOf(await source(), "statusStyle");
    expect(status).toContain('display: "flex"');
    expect(status).toContain('flex: "1 1 auto"');
    expect(status).toMatch(/minHeight:\s*0\b/u);
    expect(status).toContain('alignItems: "center"');
    expect(status).toContain('justifyContent: "center"');
    expect(status).toContain('paddingBlock: "24px"');
    expect(status).not.toContain("border");
    expect(status).not.toContain("background");
  });

  test("卡片里的 ListGroup 不重复卡片底盘（抹平描边 / 圆角 / 底色，分组头与行间线保留）", async () => {
    const css = await source();
    const nested = /\$\{rootStyle\} \[data-role="list-group"\][\s\S]*?\}\);/u.exec(css)?.[0];
    if (nested === undefined) throw new Error("卡片里没有抹平 ListGroup 外框的规则");
    expect(nested).toContain("border: 0");
    expect(nested).toContain("borderRadius: 0");
    expect(nested).toContain('background: "transparent"');
    // `ListGroup` 自己（单独用时仍是卡片）不在这条里被改：它那份样式源的描边还在。
    const listGroup = await sourceOf("../../../components/components/ListGroup.css.ts");
    expect(styleBlockOf(listGroup, "listGroupStyle")).toMatch(/border: [`"]1px solid /u);
    expect(styleBlockOf(listGroup, "listGroupStyle")).toContain("borderRadius: 12px");
  });
});
