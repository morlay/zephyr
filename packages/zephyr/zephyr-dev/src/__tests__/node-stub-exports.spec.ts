// 判据：**契约 / 端点 / 浏览器面里不许 import node 内置**（值导入）。
//
// 为什么：这些面会被 client 图连带求值（契约面由 `contract` barrel 转出、ui 半直接在浏览器跑）。
// 一旦出现 node 内置的值导入，浏览器要么拿到被别名化的替身（缺成员就是白屏 + does not provide an
// export named ...），要么整条入口求值中断。**根因是契约面带了实现**，所以判据钉在「不许写」，
// 而不是「替身补得够不够」。替身自身仍要完整（`node:*` 的别名是全量的）：后一条用例守它。
//
// 只看**值导入**：`import type { ... }` 编译后擦除，不会把模块带进浏览器图。
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import * as nodeStub from "../node-stub/index.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");

/**
 * 会被 client 图连带求值的那几个面：契约 / 端点 / client 半 / ui 半。
 * @param file - 绝对路径。
 * @returns 是不是共享面。
 */
function isSharedFace(file: string): boolean {
  return (
    file.includes("/contract/") ||
    file.includes("/endpoint/") ||
    file.includes("/src/client/") ||
    /\.client\.tsx?$/u.test(file) ||
    file.includes("/ui/")
  );
}

/**
 * 一个面里出现的 node 值导入。
 * @param text - 源文件内容。
 * @returns 模块:成员 的集合。
 */
function valueImportsOf(text: string): Set<string> {
  const found = new Set<string>();
  const pattern = /import\s+(type\s+)?\{([^}]*)\}\s+from\s+["\x27]node:([a-z/_]+)["\x27]/gu;
  for (const match of text.matchAll(pattern)) {
    if (match[1] !== undefined) continue;
    const names = match[2];
    const module = match[3];
    if (names === undefined || module === undefined) continue;
    for (const piece of names.split(",")) {
      const name = piece.trim().split(/\s+as\s+/u)[0];
      if (name !== "") found.add(module + ":" + name);
    }
  }
  return found;
}

/**
 * 收集共享面里的 node 值导入。
 * @returns 键与文件（相对仓库根）。
 */
async function sharedNodeImports(): Promise<{ key: string; file: string }[]> {
  const found: { key: string; file: string }[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (["node_modules", "dist", "lib", "target", "__tests__"].includes(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/u.test(entry.name) || !isSharedFace(full)) continue;
      for (const key of valueImportsOf(await readFile(full, "utf8"))) {
        found.push({ key, file: full.slice(REPO.length + 1) });
      }
    }
  };
  await walk(join(REPO, "packages"));
  await walk(join(REPO, "apps"));
  return found;
}

describe("共享面与 node 内置", () => {
  test("契约 / 端点 / 浏览器面不许 import node 内置（值导入）", async () => {
    const violations = (await sharedNodeImports()).map((entry) => entry.key + " <- " + entry.file);
    expect(
      violations.sort(),
      "这些面会被浏览器求值：实现要挪到宿主侧（做法见 app-env.base.ts）",
    ).toEqual([]);
  });

  test("替身仍然覆盖全量 node 内置别名", () => {
    // NODE_BUILTIN 把全部内置都别名到替身：真有人写错时它必须存在，
    // 否则失败信息变成「模块求值中断」，比这条判据难读得多。
    const expected = [
      "Duplex",
      "PassThrough",
      "Readable",
      "Transform",
      "Writable",
      "basename",
      "dirname",
      "extname",
      "isAbsolute",
      "join",
      "normalize",
      "pipeline",
      "promises",
      "relative",
      "resolve",
      "sep",
    ];
    expect(Object.keys(nodeStub).sort()).toEqual(expected.sort());
  });
});
