// 判据：token 默认值生成物与上游 `design-platform.css` 的解析结果一致（不手抄，改源就必须重跑生成脚本）。
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { parseDesignPlatformTokens } from "../tokens/design-platform-tokens.ts";
import { renderDesignPlatformDefaults, SOURCE_PATH } from "../tokens/render-defaults.ts";
import { DESIGN_PLATFORM_DEFAULTS } from "../tokens/design-platform-defaults.generated.ts";

/** 上游样式源（仓库根起算）。 */
const SOURCE = fileURLToPath(new URL(`../../../../../../${SOURCE_PATH}`, import.meta.url));

/** 生成物文件。 */
const GENERATED = fileURLToPath(
  new URL("../tokens/design-platform-defaults.generated.ts", import.meta.url),
);

describe("token 默认值生成物", () => {
  test("生成物 = 上游 design-platform.css 的解析结果（改源后要重跑生成脚本）", async () => {
    const parsed = parseDesignPlatformTokens(await readFile(SOURCE, "utf8"));
    expect(await readFile(GENERATED, "utf8")).toBe(renderDesignPlatformDefaults(parsed));
    expect(DESIGN_PLATFORM_DEFAULTS).toEqual(parsed);
  });

  test("浅 / 深两套值都解析到了（抽样 bg-base）", async () => {
    const parsed = parseDesignPlatformTokens(await readFile(SOURCE, "utf8"));
    expect(parsed["--dsw-alias-bg-base"]?.light).toBe("var(--dsw-static-neutral-bluish-00)");
    expect(parsed["--dsw-alias-bg-base"]?.dark).toBe("var(--dsw-static-neutral-bluish-950)");
    expect(Object.keys(parsed).length).toBeGreaterThan(100);
  });
});
