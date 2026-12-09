// 运维动作区的**入口判据**（纯函数）：banner 显不显示、压缩按钮可不可用、旁边写什么数字。
//
// 为什么单独一个模块：这三条是「什么时候让用户看见什么」的判据，页面只按结果渲染；
// 放进页面里就只能靠渲染测（DOM 里 CSS module / React 都会掺进来），而这里的判据是纯算术。
import type { LibraryStatus } from "../shape.ts";

// 1 小时 / 1 分钟 / 秒的可读写法：只用于按钮旁与完成提示里的数字。
function humanBytes(size: number): string {
  const mb = size / (1024 * 1024);
  if (mb >= 1024) return (mb / 1024).toFixed(1) + " GB";
  if (mb >= 1) return mb.toFixed(0) + " MB";
  return (size / 1024).toFixed(0) + " KB";
}

/** 运维动作区的渲染决定：页面照着画，不自己判。 */
export interface OpsActions {
  // 顶部 banner：有待迁移 / 未建索引的会话时出现（数字取两个来源的和）。
  readonly banner:
    | { readonly visible: false }
    | { readonly visible: true; readonly sessions: number; readonly pendingMigrations: number };
  // 压缩按钮：只有服务端说「值得压缩」时才可用；旁边显示可回收量。
  readonly compress:
    | { readonly enabled: false }
    | { readonly enabled: true; readonly reclaimable: string };
}

/**
 * 由库状态算出运维动作区的渲染决定。
 * @param status - `sessionAdmin/libraryStatus` 的结果（还没读到就是 undefined）。
 * @returns banner 与压缩按钮的决定。
 */
export function opsActionsOf(status: LibraryStatus | undefined): OpsActions {
  if (status === undefined) return { banner: { visible: false }, compress: { enabled: false } };
  const sessions = status.unmigratedSessions;
  const banner =
    status.pendingMigrations > 0 || sessions > 0
      ? { visible: true as const, sessions, pendingMigrations: status.pendingMigrations }
      : { visible: false as const };
  const compress =
    status.vacuumRecommended && status.reclaimableBytes !== undefined && status.reclaimableBytes > 0
      ? { enabled: true as const, reclaimable: humanBytes(status.reclaimableBytes) }
      : { enabled: false as const };
  return { banner, compress };
}

/**
 * 字节数的人类可读写法（完成提示里显示「回收 X MB」）。
 * @param size - 字节。
 * @returns 例如 `1.2 GB` / `480 MB` / `12 KB`。
 */
export function humanBytesOf(size: number): string {
  return humanBytes(size);
}
