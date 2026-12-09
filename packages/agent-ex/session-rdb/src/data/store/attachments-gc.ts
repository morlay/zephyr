// 附件回收：磁盘上「没有任何索引引用」的对象（与它们的 alias）在保留期之后删掉。
//
// 目录布局照上游 `attachment-local`（`<数据根>/attachments/v1`）：
//   objects/<sha 前两位>/<sha>            图片对象（内容寻址）
//   file-objects/<sha 前两位>/<sha>       文件对象（内容寻址）
//   files/<sha 前两位>/<sha>/<显示名>      文件对象的 alias（硬链接，占同一个 inode）
//   tmp/<uuid>                            写入时的暂存件
// 我们**不接管**这套布局：只删文件，不建目录、不移动、不改命名。
import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";

export interface AttachmentGcOptions {
  /** `attachments/v1` 的绝对路径。 */
  readonly root: string;
  /** 仍被引用的附件 id（`sha256:<hex>`）。 */
  readonly referenced: ReadonlySet<string>;
  /** 保留期（毫秒）：比它新的文件一律不动（可能是刚上传、事件还没落库）。 */
  readonly retentionMs: number;
  /** 判定年龄的基准时刻（毫秒；用例给固定值）。 */
  readonly now: number;
}

export interface AttachmentGcReport {
  /** 删掉的对象数（objects + file-objects，一个内容只算一次）。 */
  readonly objects: number;
  /** 跟着一起删掉的 alias 目录数。 */
  readonly aliases: number;
  /** 清掉的陈旧暂存件数。 */
  readonly temporary: number;
}

/**
 * 回收一次（幂等：第二次没有候选）。
 *
 * 判据：磁盘上有、索引里没有、且 mtime 早于 `now - retentionMs`。三条件缺一不删——
 * 「索引里没有」可能是回填还没跑完，「还新」可能是上传完成而事件未提交。
 * @param options - 根目录、引用集、保留期与基准时刻。
 * @returns 各项删掉的个数。
 */
export async function collectOrphanAttachments(
  options: AttachmentGcOptions,
): Promise<AttachmentGcReport> {
  const cutoff = options.now - options.retentionMs;
  const objects = await sweepContentAddressed(join(options.root, "objects"), options, cutoff);
  const fileObjects = await sweepContentAddressed(
    join(options.root, "file-objects"),
    options,
    cutoff,
  );
  const aliases = await sweepAliases(join(options.root, "files"), options, cutoff);
  const temporary = await sweepTemporary(join(options.root, "tmp"), cutoff);
  return { objects: objects + fileObjects, aliases, temporary };
}

// 内容寻址目录：`<shard>/<sha>`；删完把空的 shard 目录也收掉（不制造空目录残留）。
async function sweepContentAddressed(
  dir: string,
  options: AttachmentGcOptions,
  cutoff: number,
): Promise<number> {
  let removed = 0;
  for (const shard of await listDirectory(dir)) {
    const shardPath = join(dir, shard);
    let empty = true;
    for (const sha of await listDirectory(shardPath)) {
      const path = join(shardPath, sha);
      const info = await stat(path).catch(() => undefined);
      if (info === undefined) continue;
      if (!info.isFile()) {
        empty = false;
        continue;
      }
      if (options.referenced.has(`sha256:${sha}`) || info.mtimeMs > cutoff) {
        empty = false;
        continue;
      }
      await rm(path, { force: true });
      removed += 1;
    }
    if (empty) await rm(shardPath, { recursive: true, force: true });
  }
  return removed;
}

// alias 目录：`<shard>/<sha>/<显示名>`；对象不再被引用且 alias 都过期时整目录删。
async function sweepAliases(
  dir: string,
  options: AttachmentGcOptions,
  cutoff: number,
): Promise<number> {
  let removed = 0;
  for (const shard of await listDirectory(dir)) {
    const shardPath = join(dir, shard);
    let empty = true;
    for (const sha of await listDirectory(shardPath)) {
      const shaPath = join(shardPath, sha);
      const names = await listDirectory(shaPath);
      if (names.length === 0) {
        await rm(shaPath, { recursive: true, force: true });
        continue;
      }
      const stale =
        !options.referenced.has(`sha256:${sha}`) && (await isOlderThan(shaPath, cutoff));
      if (!stale) {
        empty = false;
        continue;
      }
      await rm(shaPath, { recursive: true, force: true });
      removed += 1;
    }
    if (empty) await rm(shardPath, { recursive: true, force: true });
  }
  return removed;
}

// 暂存件：写入中的临时文件是 `<tmp>/<uuid>`；过期的直接清（上游写完会自己删，这里只收残骸）。
async function sweepTemporary(dir: string, cutoff: number): Promise<number> {
  let removed = 0;
  for (const name of await listDirectory(dir)) {
    const path = join(dir, name);
    if (!(await isOlderThan(path, cutoff))) continue;
    await rm(path, { recursive: true, force: true });
    removed += 1;
  }
  return removed;
}

async function listDirectory(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch {
    // 目录不存在：这一块没被上游用过（没有附件 / 没有文件附件），不是失败。
    return [];
  }
}

async function isOlderThan(path: string, cutoff: number): Promise<boolean> {
  const info = await stat(path).catch(() => undefined);
  return info !== undefined && info.mtimeMs <= cutoff;
}
