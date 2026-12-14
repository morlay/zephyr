// **契约 / 端点面只许生成物**：那两面是「上游声明的如实投影」，手写物住该面的 `_internal/`
// （由 `_internal/index.ts` 统一转出，见 `contract-generator` 的 `renderIndex`）。
//
// 判据是**头注**，不是文件名模式（`*.contract.ts` 这类）：文件名随生成规则变，头注是机器写的、
// 不会骗人。这比「`*.contract.ts` 必须生成」更严——它连 `command-entry.ts` 这种「看着像词汇、
// 其实是手写转出」的文件也管住：**手写物只有 `_internal/` 一个合法的家**。
//
// **`agent-ex` 不纳入**：那些包不承载上游（`contract-generator` 的 `DOMAINS` 里它们 owner 是 0 条），
// 生成器根本不碰，它们的 `contract/` `endpoint/` 本来就是手写的面。
//
// 为什么在根上判而不是逐包判：这条判据问的是「这一面**整体**是不是生成物」，逐包脚本只看得见自己，
// 而且它的夹具世界（合成包目录）天然没有头注——在那里判，等于给每个判据用例加一道无关的门。
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
// 面目录下「不算面」的子目录只有一份清单（`rules.ts` 的 `NON_FACE_DIRS`）：这条判据与
// 「前后端友好」（`package-audit.ts` 的 C②）必须同源——它们是一对，一个要求手写物搬进 `_internal/`，
// 另一个就不能再对 `_internal/` 里贴宿主的东西报红。抄第二份的后果见那个常量的注释。
import { isGeneratedArtifact, NON_FACE_DIRS } from "./rules.ts";

/**
 * 扫全仓 `src/{contract,endpoint}/**`，列出**没有生成器头注**的文件（= 该搬进 `_internal/` 的手写物）。
 * @param root - 仓库根。
 * @returns `files`：判过的文件数（不含 `_internal/**`）；`violations`：手写却住在面上的文件。
 */
export async function findHandwrittenFaceViolations(root: string): Promise<{
  files: number;
  violations: readonly { file: string }[];
}> {
  const violations: { file: string }[] = [];
  let files = 0;
  for (const layer of await readdir(join(root, "packages"), { withFileTypes: true }).catch(
    () => [],
  )) {
    if (!layer.isDirectory() || layer.name === "agent-ex") continue;
    const layerDir = join(root, "packages", layer.name);
    for (const pkg of await readdir(layerDir, { withFileTypes: true }).catch(() => [])) {
      if (!pkg.isDirectory()) continue;
      for (const face of ["contract", "endpoint"] as const) {
        const found = await underFace(root, join(layerDir, pkg.name, "src", face));
        files += found.files;
        violations.push(...found.violations);
      }
    }
  }
  return {
    files,
    violations: violations.sort((left, right) => left.file.localeCompare(right.file)),
  };
}

/**
 * 递归收一个面目录里的 `.ts`，把缺头注的记成违规（`_internal/**` 与测试整枝跳过）。
 * @param root - 仓库根（报相对路径用）。
 * @param dir - 当前目录。
 * @returns 累计的文件数与违规。
 */
async function underFace(
  root: string,
  dir: string,
): Promise<{ files: number; violations: { file: string }[] }> {
  const violations: { file: string }[] = [];
  let files = 0;
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (NON_FACE_DIRS.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await underFace(root, path);
      files += nested.files;
      violations.push(...nested.violations);
      continue;
    }
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
    files += 1;
    if (isGeneratedArtifact(await readFile(path, "utf8").catch(() => ""))) continue;
    violations.push({ file: relative(root, path).split("\\").join("/") });
  }
  return { files, violations };
}
