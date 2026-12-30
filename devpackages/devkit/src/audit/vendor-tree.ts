// 「被审计的根下有没有上游 `vendor/` 树」的唯一口径。
//
// 依赖上游源码的子判据（主题契约生成物、上游装配差集…）在**没有 vendor 树**的根上（夹具根、只跑单条判据的
// 单元场景）不该抛错、也不该假红：那里本来就没有上游可比，跳过即可。两处各写一份 stat 会漂，收在这里。
import { stat } from "node:fs/promises";
import { join } from "node:path";

/**
 * 被审计的根下有没有 `vendor/` 目录。
 * @param root - 被审计的根。
 * @returns 有（目录）为 `true`；不存在或不是目录为 `false`。
 */
export async function hasVendorTree(root: string): Promise<boolean> {
  return await stat(join(root, "vendor"))
    .then((info) => info.isDirectory())
    .catch(() => false);
}
