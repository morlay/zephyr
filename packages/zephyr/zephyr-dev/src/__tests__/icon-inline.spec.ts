// 图标内联插件的判据：具名导入换成同文件内的定义（产物里没有 `lucide-react` / `simple-icons` 的 import）。
// 数据取自**已安装的包**：lucide 的图标文件（`dist/esm/icons/<kebab>.mjs`）与 simple-icons 的 `index.mjs`。
import { describe, expect, test } from "@morlay/zephyr-app/testing";
import { inlineIconsIn } from "../cordis-assets/icon-inline.ts";

/** 仓库根（本文件在 `packages/zephyr/zephyr-dev/src/__tests__/` 下，五层到根）。 */
const REPO = new URL("../../../../../", import.meta.url).pathname;

/** 被处理的文件（图标调用点所在处：从这里能解析到 lucide-react）。 */
const COMPONENT_FILE = `${REPO}packages/zephyr/zephyr-ui/src/components/components/Checkbox.tsx`;

/** 上游 `SiteGlyph.tsx`（simple-icons 的调用点）。 */
const SITE_GLYPH_FILE = `${REPO}vendor/deepseek-harness/packages/client/ui-primitives/src/client/SiteGlyph.tsx`;

/** 跑一次内联（插件的 `transform` 逻辑；没有可内联的导入时 `undefined`）。 */
async function inlined(code: string, id: string): Promise<string | undefined> {
  return await inlineIconsIn(code, id, REPO);
}

describe("图标内联插件（icon-inline）", () => {
  test("lucide-react 具名导入 → 同文件内联组件（无 lucide import，只含用到的图标）", async () => {
    const code = [
      'import { Check, Search as Look } from "lucide-react";',
      "export const a = () => <Check />;",
      "export const b = () => <Look />;",
    ].join("\n");
    const result = await inlined(code, COMPONENT_FILE);
    const out = result ?? "";
    expect(out, "不再有 lucide 的 import").not.toContain('from "lucide-react"');
    expect(out, "有内联的 createElement 与工厂").toContain("__zephyrInlineLucideIcon");
    expect(out, "图标数据内联").toContain('__zephyrInlineLucideIcon("check"');
    expect(out, "别名保留").toContain('const Look = __zephyrInlineLucideIcon("search"');
    expect(out, "只内联用到的图标").not.toContain('"archive"');
    expect(out, "原来的用法还在").toContain("<Check />");
  });

  test("simple-icons 具名导入 → 同文件内联数据对象（type 导入原样留着）", async () => {
    const code = [
      "import type { SimpleIcon } from 'simple-icons'",
      "import { siGithub, siApple } from 'simple-icons'",
      "export const icons: SimpleIcon[] = [siGithub, siApple]",
    ].join("\n");
    const result = await inlined(code, SITE_GLYPH_FILE);
    const out = result ?? "";
    expect(out, "值导入不再有").not.toMatch(/import\s*\{[^}]*siGithub/u);
    expect(out, "数据对象内联").toContain("const siGithub = {");
    expect(out, "带 path 与自包含的 svg getter").toContain("this.title");
    expect(out, "第二枚也在").toContain("const siApple = {");
  });

  test("不支持的形态原样放行：default / namespace / 子路径 / `import type` 整条", async () => {
    const forms = [
      'import Lucide from "lucide-react";',
      'import * as Lucide from "lucide-react";',
      'import { Check } from "lucide-react/icons/check";',
      'import type { SimpleIcon } from "simple-icons";',
    ];
    for (const form of forms) {
      const code = `${form}\nexport const x = 1;`;
      expect(await inlined(code, COMPONENT_FILE), `${form} 不该被改`).toBeUndefined();
    }
  });

  test("没有目标包 / 不是脚本的文件直接放行（不读盘）", async () => {
    expect(await inlined("export const a = 1;", COMPONENT_FILE)).toBeUndefined();
    expect(
      await inlined('import { Check } from "lucide-react";', `${REPO}foo.css`),
    ).toBeUndefined();
  });
});
