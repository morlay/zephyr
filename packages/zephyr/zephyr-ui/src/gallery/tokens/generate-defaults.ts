// 生成 `design-platform-defaults.generated.ts`：从上游 `design-platform.css` 解析 token 默认值。
//
// 跑法（仓库根）：`pnpm exec node packages/zephyr/zephyr-ui/src/gallery/tokens/generate-defaults.ts`
// 一致性由 `src/gallery/__tests__/token-defaults.spec.ts` 守：改了上游样式而没重跑，这条就红。
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseDesignPlatformTokens } from "./design-platform-tokens.ts";
import { renderDesignPlatformDefaults, SOURCE_PATH } from "./render-defaults.ts";

const sourceUrl = new URL(`../../../../../../${SOURCE_PATH}`, import.meta.url);
const outputUrl = new URL("./design-platform-defaults.generated.ts", import.meta.url);

const css = await readFile(sourceUrl, "utf8");
const tokens = parseDesignPlatformTokens(css);
await writeFile(outputUrl, renderDesignPlatformDefaults(tokens), "utf8");
process.stdout.write(
  `design-platform-defaults.generated.ts 已生成：${String(Object.keys(tokens).length)} 个 token（${fileURLToPath(outputUrl)}）\n`,
);
