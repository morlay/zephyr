// 表名只有一个 home：`data/store/`（读写实现）与 `data/entities/`（表定义）。
//
// 判据来自 `.agents/standards/READ_PATH.md`：「表引用只有一个 home：`t_session_*` / `t_events` 只出现在
// `data/store/`；管理面与端点只经日志端口，不直接拼表名」。它靠一眼看不出——管理面里一句
// `sum("x", "t_events")` 就是第二条读路径的入口，所以做成一条会红的扫描：
// 注释不算（注释里提到表名是解释），代码里出现 `t_<名字>` 就算越界。
//
// 为什么在根 `__tests__/`：判据是 `src/` 全树的结构事实，不属于任何单一面。
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/session-rdb/testing";

const SRC = join(import.meta.dirname, "..");

// 允许出现表名的两处：表定义（`data/entities/`）与读写实现（`data/store/`）。
const OWNERS = ["data/entities", "data/store"];

async function sourcesOf(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "vendor") continue;
      files.push(...(await sourcesOf(path)));
      continue;
    }
    if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
  }
  return files;
}

// 去掉注释：整行 `//`、行尾 `// …`、以及 `/* … */` 块（块注释里提到表名是解释，不是引用）。
function codeOf(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/u, ""))
    .join("\n");
}

describe("表名归属", () => {
  test("表名只出现在 data/store 与 data/entities（管理面与端点不拼表名）", async () => {
    const offenders: string[] = [];
    for (const file of await sourcesOf(SRC)) {
      const relative = file.replace(SRC + "/", "");
      if (OWNERS.some((owner) => relative.startsWith(owner + "/"))) continue;
      const code = codeOf(await readFile(file, "utf8"));
      for (const [index, line] of code.split("\n").entries()) {
        const match = /\bt_[a-z0-9_]+/u.exec(line);
        if (match === null) continue;
        offenders.push(`${relative}:${String(index + 1)}: ${match[0]} — ${line.trim()}`);
      }
    }
    expect(
      offenders,
      "表名越界：管理面/端点/契约里拼了表名，请改走日志端口或 `data/store/`",
    ).toEqual([]);
  });
});
