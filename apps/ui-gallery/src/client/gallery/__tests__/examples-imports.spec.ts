// 判据（`__examples__` 的口径，与 `__tests__` 同档）：
// 1. 跨目录引用一律走包名出口（`@morlay/zephyr-ui`），只允许**同目录**相对导入（`./shared` 这类）；
// 2. 两个 examples 目录的共享展示壳是同内容的镜像（跨目录相对 import 不允许，shared 又不是包出口）；
// 3. `__examples__` 只被 gallery 的 `import.meta.glob` 收：生产 barrel 不 import 它（非生产面不进产物）。
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";

/** 仓库根（app 的 gallery 测试目录 6 层到根）。 */
const ROOT = fileURLToPath(new URL("../../../../../../", import.meta.url));

/** 两个 examples 目录（组件旁 / 布局旁）。 */
const EXAMPLES_DIRS = [
  `${ROOT}packages/zephyr/zephyr-ui/src/components/components/__examples__`,
  `${ROOT}packages/zephyr/zephyr-ui/src/components/layouts/__examples__`,
];

/** 生产 barrel（不该出现 `__examples__`）。 */
const BARRELS = [
  `${ROOT}packages/zephyr/zephyr-ui/src/components/components/index.ts`,
  `${ROOT}packages/zephyr/zephyr-ui/src/components/layouts/index.ts`,
];

describe("`__examples__` 的口径", () => {
  test('跨目录引用走包名：没有 `from "../…"` 这种相对导入', async () => {
    const offenders: string[] = [];
    for (const dir of EXAMPLES_DIRS) {
      for (const file of await readdir(dir)) {
        // 示例的样式表也在口径里（`shared.css.ts` 的两个镜像不许互相相对 import）。
        if (!file.endsWith(".tsx") && !file.endsWith(".css.ts")) continue;
        const text = await readFile(`${dir}/${file}`, "utf8");
        if (/from\s+"\.\.\//u.test(text)) offenders.push(`${dir}/${file}`);
      }
    }
    expect(offenders, `这些示例用了跨目录相对导入：\n${offenders.join("\n")}`).toEqual([]);
  });

  test("共享展示壳在两个 examples 目录里是同内容的镜像", async () => {
    const [componentsDir, layoutsDir] = EXAMPLES_DIRS;
    if (componentsDir === undefined || layoutsDir === undefined)
      throw new Error("缺 examples 目录");
    expect(await readFile(`${layoutsDir}/shared.tsx`, "utf8")).toBe(
      await readFile(`${componentsDir}/shared.tsx`, "utf8"),
    );
    // 批 5：共享样式表迁成 `shared.css.ts`（两个 examples 目录同内容）。
    expect(await readFile(`${layoutsDir}/shared.css.ts`, "utf8")).toBe(
      await readFile(`${componentsDir}/shared.css.ts`, "utf8"),
    );
  });

  test("生产 barrel 不 import `__examples__`（非生产面不进产物）", async () => {
    for (const barrel of BARRELS) {
      const text = await readFile(barrel, "utf8");
      expect(text.includes("__examples__"), `${barrel} 引了 __examples__`).toBe(false);
    }
  });
});
