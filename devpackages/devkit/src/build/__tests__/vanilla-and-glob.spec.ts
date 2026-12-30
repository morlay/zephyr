// 判据：单包构建（`hostBuildOptions`）里 `.css.ts` 被编译、`import.meta.glob` 被展开。
//
// 两件事 rolldown 1.6 都不做，插件住在 `../vanilla-css.ts` 与 `../import-meta-glob.ts`
// （与 zephyr-dev 的同名文件逐字同形）：`devkit build --filter @morlay/zephyr-ui` 的产物里不能
// 留未编译的 `style()` 调用，也不能留 `import.meta.glob`。
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { hostBuildOptions } from "../compile.ts";

describe("hostBuildOptions：.css.ts 与 import.meta.glob", () => {
  /**
   * 建一份 fixture 并走真实构建选项打一次。
   * @returns 产物正文（单个入口 chunk）。
   */
  async function productOf(): Promise<string> {
    const work = await realpath(await mkdtemp(join(tmpdir(), "devkit-ve-glob-")));
    onTestFinished(() => rm(work, { recursive: true, force: true }));
    await mkdir(join(work, "src", "examples"), { recursive: true });
    await writeFile(
      join(work, "package.json"),
      `${JSON.stringify({ name: "@local/ve-fixture", version: "1.0.0" })}\n`,
      "utf8",
    );
    await writeFile(
      join(work, "src", "style.css.ts"),
      [
        'import { style } from "@vanilla-extract/css";',
        'export const box = style({ color: "red", paddingTop: 8 });',
        "",
      ].join("\n"),
      "utf8",
    );
    await writeFile(join(work, "src", "examples", "a.tsx"), "export const a = 1;\n", "utf8");
    await writeFile(join(work, "src", "examples", "b.tsx"), "export const b = 2;\n", "utf8");
    await writeFile(
      join(work, "src", "index.ts"),
      [
        'import { box } from "./style.css.ts";',
        'const eager = import.meta.glob("./examples/*.tsx", { eager: true });',
        // 字符串 / 模板串 / 正则 / 注释里的同名文本是数据，不是调用（本文件自己的错误消息就含 `import.meta.glob(`）。
        'const message = "import.meta.glob( 没有配对的括号";',
        "const tpl = `import.meta.glob( 模板串里的文本`;",
        "const pattern = /import.meta.glob\\(/u;",
        '// import.meta.glob("./comments/*.tsx") 是注释',
        "export const out = { box, eager, message, tpl, pattern };",
        "",
      ].join("\n"),
      "utf8",
    );
    const bundle = await rolldown(
      hostBuildOptions({
        name: "@local/ve-fixture",
        input: { index: join(work, "src", "index.ts") },
        cwd: work,
      }),
    );
    try {
      const { output } = await bundle.generate({ format: "es", entryFileNames: "[name].mjs" });
      const chunk = output.find((item) => item.type === "chunk");
      if (chunk === undefined || chunk.type !== "chunk") throw new Error("no chunk");
      return chunk.code;
    } finally {
      await bundle.close();
    }
  }

  test(".css.ts 被编译：产物里是 class 名与内联注入，不是未求值的 style() 调用", async () => {
    const code = await productOf();
    expect(code).toMatch(/style_box__[a-z0-9]+/u);
    expect(code).not.toContain("style({");
    expect(code).toContain("data-plugin-css");
    expect(code).toContain("color:red");
  });

  test("import.meta.glob 被展开成静态 import 的映射；字符串 / 模板串 / 正则 / 注释里的同名文本原样保留", async () => {
    const code = await productOf();
    // 调用被展开（产物里不留 `import.meta.glob("./examples…`）；文本形态不是调用，原样留着（不误当调用炸掉）。
    expect(code).not.toContain('import.meta.glob("./examples');
    expect(code).toContain("import.meta.glob( 没有配对的括号");
    expect(code).toContain("import.meta.glob( 模板串里的文本");
    expect(code).toMatch(/\/import\.meta\.glob\\\(\/u/u);
    expect(code).toContain('"./examples/a.tsx"');
    expect(code).toContain('"./examples/b.tsx"');
    expect(code).toContain("a: () => 1");
    expect(code).toContain("b: () => 2");
  });
});
