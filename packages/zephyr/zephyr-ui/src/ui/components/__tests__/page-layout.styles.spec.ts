// 独立页面容器的样式契约（node 环境，读样式源）：把「52px 页头与窗口 chrome 同行 + 侧栏收起让位」、
// 「960px 居中列 + clamp 内距」、「滚动层 min-height: 0 + overflow-y: auto」、「状态态整屏居中」钉住——
// 几何本来只在浏览器里看，这条钉的是这些度量别再被删掉。
//
// 批 5：样式源从 `PageLayout.module.css` 换成 `PageLayout.css.ts`（`vars.*` 解析成主题里的实际 px 后量同一套值）。

import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import {
  resolvedVanillaSource,
  styleBlockOf,
} from "../../../components/components/__tests__/support/theme-source.ts";
import { tokenDefaultOf } from "../../../theme/defaults.ts";

/** 把 `var(--zui-*)` 换成主题里的默认值（尺度域单值；这里量的是 px / 字重 / 字号）。 */
function resolveTokens(text: string): string {
  return text.replace(
    /var\((--zui-[a-z0-9-]+)\)/gu,
    (matched, name: string) => tokenDefaultOf(name) ?? matched,
  );
}

/** 读 `PageLayout.css.ts` 并把 token 解析成实际值（ui 面不引 `src/theme`，token 写的是变量名字符串）。 */
async function source(): Promise<string> {
  return resolveTokens(await resolvedVanillaSource("../PageLayout.css.ts", import.meta.url));
}

describe("独立页面容器的样式契约", () => {
  test("页面根占满 main 且自己不滚（滚动交给滚动层）", async () => {
    const page = styleBlockOf(await source(), "pageStyle");
    expect(page).toContain('width: "100%"');
    expect(page).toContain('height: "100%"');
    expect(page).toMatch(/minHeight:\s*0\b/u);
    expect(page).toContain('overflow: "hidden"');
  });

  test("页头：底线挂在这一列的底边；第一行 52px（8px 上下内距 + 36px 内容行），标题 16/24/500", async () => {
    const css = await source();
    const header = styleBlockOf(css, "headerStyle");
    expect(header).toContain('flex: "none"');
    // 底线在页头这一列的底边（附属行在它里面，所以底线 = 页头与内容列的交界）。
    expect(header).toContain('borderBottom: "0.5px solid');
    const row = styleBlockOf(css, "barRowStyle");
    expect(row).toContain('padding: "8px 16px"');
    expect(row).toContain("minHeight: 36");
    const title = styleBlockOf(css, "titleStyle");
    expect(title).toContain('fontSize: "16px"');
    expect(title).toContain('lineHeight: "24px"');
    expect(title).toContain('fontWeight: "500"');
  });

  test("滚动层能收缩并自己滚（min-height: 0 + overflow-y: auto + 贴右滚动条）", async () => {
    const scroll = styleBlockOf(await source(), "scrollStyle");
    expect(scroll).toContain('flex: "1 1 auto"');
    expect(scroll).toMatch(/minHeight:\s*0\b/u);
    expect(scroll).toContain('overflowY: "auto"');
    expect(scroll).toContain('scrollbarGutter: "stable"');
  });

  test("内容列：960px 上限 + clamp(24px,4vw,48px) 两侧内距 + 上下 48px（上游一级页面同款）", async () => {
    const content = styleBlockOf(await source(), "contentStyle");
    expect(content).toContain('maxWidth: "calc(960px + 2 * clamp(24px, 4vw, 48px))"');
    // 上 / 左右 / 下：48（上游 44 取整到 space-11）/ clamp(24px, 4vw, 48px) / 48。
    expect(content).toContain('padding: "48px clamp(24px, 4vw, 48px) 48px"');
    expect(content).toContain('margin: "0 auto"');
  });

  test('撑满档（width="full"）：去 960 上限、内距收紧到 16/20', async () => {
    const full = styleBlockOf(await source(), "contentFullStyle");
    expect(full).toContain('maxWidth: "none"');
    expect(full).toContain('padding: "16px 20px"');
    expect(full).toContain("margin: 0");
  });

  test("附属行（subtitle）：左右内距与内容列对齐、下不留内距（紧贴页头底线），不自己画底色 / 底线", async () => {
    const subtitle = styleBlockOf(await source(), "subtitleStyle");
    // 与 contentStyle 同一套：960 上限 + clamp(24px, 4vw, 48px) 两侧内距 + 上 8（与标题行隔 16）+ 下 0。
    expect(subtitle).toContain('maxWidth: "calc(960px + 2 * clamp(24px, 4vw, 48px))"');
    expect(subtitle).toContain('padding: "8px clamp(24px, 4vw, 48px) 0"');
    expect(subtitle).toContain('margin: "0 auto"');
    // 底线归页头那一列：附属行自己不带底色 / 底线 / 阴影。
    expect(subtitle).not.toContain("background");
    for (const prop of ["borderBottom", "borderBlockEnd", "borderInlineEnd", "boxShadow"]) {
      expect(subtitle).not.toContain(prop);
    }
  });

  test('附属行的撑满档（width="full"）：与内容列同款左右 20 内距，同样紧贴页头底线', async () => {
    const full = styleBlockOf(await source(), "subtitleFullStyle");
    expect(full).toContain('maxWidth: "none"');
    expect(full).toContain('padding: "8px 20px 0"');
    expect(full).toContain("margin: 0");
  });

  test('不滚档（scroll="none"）：滚动层只留布局，内容列吃掉剩下的高度且不自滚', async () => {
    const css = await source();
    const none = styleBlockOf(css, "scrollNoneStyle");
    expect(none).toContain('display: "flex"');
    expect(none).toContain('flexDirection: "column"');
    expect(none).toContain('overflowY: "hidden"');
    const fill = styleBlockOf(css, "contentFillStyle");
    expect(fill).toContain('flex: "1 1 auto"');
    expect(fill).toMatch(/minHeight:\s*0\b/u);
    expect(fill).toContain('overflow: "hidden"');
  });

  test("工作区：左列 228px + 右列内容；页头让出 macOS 侧栏收起时的窗口按钮与前置控件", async () => {
    const css = await source();
    expect(styleBlockOf(css, "workspaceStyle")).toContain(
      'gridTemplateColumns: "228px minmax(0, 1fr)"',
    );
    expect(css).toContain('[data-platform="darwin"] [data-sidebar-collapsed] .${barRowStyle}');
    expect(css).toContain("paddingInlineStart: 168");
  });

  test("状态态整屏居中（吃掉剩下的高度）", async () => {
    const status = styleBlockOf(await source(), "statusStyle");
    expect(status).toContain('flex: "1 1 auto"');
    expect(status).toContain('alignItems: "center"');
    expect(status).toContain('justifyContent: "center"');
  });
});
