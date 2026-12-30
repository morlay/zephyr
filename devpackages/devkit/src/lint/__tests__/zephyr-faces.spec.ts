// 判据：示例（`__examples__`）跨目录引用走包名出口（正反用例）。
//
// 规则住在 `../zephyr-faces.ts` 的 `examples-need-package-name`（oxlint 插件；配置在
// `../rules/exports.ts` 启用）。这里直接调 `rule.create` 的 visitor——不需要起 oxlint 进程。
import { describe, expect, test } from "@morlay/zephyr/testing";
import plugin from "../zephyr-faces.ts";

const rule = plugin.rules["examples-need-package-name"];

/** 组件示例文件的绝对路径（`packages/zephyr/zephyr-ui` 下）。 */
const EXAMPLES_DIR = "/repo/packages/zephyr/zephyr-ui/src/components/components/__examples__";

/**
 * 跑一条 `import` 的判定。
 * @param file - 当前文件绝对路径。
 * @param specifier - import 说明符。
 * @returns 报出的消息（空数组 = 绿）。
 */
function lintImport(file: string, specifier: string): readonly string[] {
  const reported: string[] = [];
  const visitor = rule.create({
    filename: file,
    report: (descriptor) => {
      reported.push(descriptor.message);
    },
  });
  visitor.ImportDeclaration({
    type: "ImportDeclaration",
    source: { type: "Literal", value: specifier },
  });
  return reported;
}

describe("examples-need-package-name（__examples__ 跨目录相对引用）", () => {
  test("红：示例用相对路径跨目录引组件（`../../Button.tsx`）→ 报错并给出包名出口", () => {
    const messages = lintImport(`${EXAMPLES_DIR}/Button.tsx`, "../../Button.tsx");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("@morlay/zephyr-ui");
    expect(messages[0]).toContain("../../Button.tsx");
  });

  test("红：示例引别的面（`src/ui/components/PageLayout.tsx`）也要走包名出口", () => {
    const messages = lintImport(
      "/repo/packages/zephyr/zephyr-ui/src/ui/components/__examples__/PageLayout.tsx",
      "../PageLayout.tsx",
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("@morlay/zephyr-ui");
  });

  test("绿：同一个 __examples__ 目录内的相对引用放行（`./shared.tsx` 与它的子目录）", () => {
    expect(lintImport(`${EXAMPLES_DIR}/Button.tsx`, "./shared.tsx")).toEqual([]);
    expect(lintImport(`${EXAMPLES_DIR}/Button.tsx`, "./fixtures/shared.tsx")).toEqual([]);
  });

  test("绿：包名出口放行（`@morlay/zephyr-ui`）", () => {
    expect(lintImport(`${EXAMPLES_DIR}/Button.tsx`, "@morlay/zephyr-ui")).toEqual([]);
  });

  test("绿：不在 __examples__ 下的文件不归这条管", () => {
    expect(
      lintImport(
        "/repo/packages/zephyr/zephyr-ui/src/components/components/Button.tsx",
        "../../Button.tsx",
      ),
    ).toEqual([]);
  });
});
