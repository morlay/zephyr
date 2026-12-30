// 主题生成器的 CLI（`just audit` 的一致性判据与这里同源：读上游源 → 渲染 → 与生成物比对）。
//
// 跑法（仓库根）：`pnpm exec node devpackages/theme-generator/src/cli.ts`
// 生成物一致性判据在 `src/__tests__/theme-tokens.spec.ts` 与 `devkit audit` 的「生成物与源一致」。
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { renderThemeTokens, renderThemeValues } from "./render.ts";
import {
  GENERATED_PATH,
  GENERATED_VALUES_PATH,
  REPO_ROOT,
  upstreamThemeTokenDefaults,
  upstreamThemeTokenNames,
} from "./tokens.ts";

const names = await upstreamThemeTokenNames();
const defaults = await upstreamThemeTokenDefaults();
await writeFile(join(REPO_ROOT, GENERATED_PATH), renderThemeTokens(names, defaults), "utf8");
await writeFile(join(REPO_ROOT, GENERATED_VALUES_PATH), renderThemeValues(names, defaults), "utf8");
process.stdout.write(
  `tokens.generated.ts / theme-values.generated.ts 已生成：${String(names.length)} 个变量` +
    `（${String(Object.keys(defaults).length)} 个有静态默认值，源根 ${REPO_ROOT}）\n`,
);
