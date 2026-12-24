// 上游契约的**码**错误：本仓没有 `HarnessError` 的出口（能力层的宿主值面只转出了五个错误类与四个落盘纯函数），
// 而契约里按码分派的几条拒绝（fork 前缀不足的码、删除预留的 `SESSION_DELETE_UNSUPPORTED`）要带上游原码。
// 码与文案都照抄上游（`session-persistence/src/storage-contract.ts` 与 `session-persistence-sqlite`）；
// 等能力层把 `HarnessError` 转出来后，这里换成它，调用点不变。

/** 上游 `SESSION_FORK_PREFIX_NOT_PERSISTED`：父会话存储的事件数不足 `endSeq`。 */
export const SESSION_FORK_PREFIX_NOT_PERSISTED = "SESSION_FORK_PREFIX_NOT_PERSISTED";

/** 上游 `SESSION_DELETE_UNSUPPORTED`：`reserveDeletion` 在本后端不支持。 */
export const SESSION_DELETE_UNSUPPORTED = "SESSION_DELETE_UNSUPPORTED";

/**
 * 造一条带上游契约码的错误（`code` 挂在与上游 `HarnessError` 同一处：调用方按它分派）。
 * @param code - 上游契约的码。
 * @param message - 照抄上游的错误文案。
 * @returns 带 `code` 的错误。
 */
export function upstreamCodedError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}
