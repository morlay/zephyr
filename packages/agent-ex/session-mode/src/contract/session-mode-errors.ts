// `session-mode` 组的业务错误：状态码、业务编码与文档文案一处定义（`/api` 载体把它们转成统一错误体）。
//
// `code` 由类名派生（`SessionNotFound` → `SESSION_NOT_FOUND`），所以每个类只写 `status`、`description` 与文案。
import { StatusError } from "@morlay/zephyr-app/api";

/** 会话不在场（404）：`GET` / 写面路由的 `{sessionId}` 查不到这个会话。 */
export class SessionNotFound extends StatusError {
  override get status(): number {
    return 404;
  }

  override get description(): string {
    return "会话不存在";
  }

  constructor(sessionId: string) {
    super(`会话不存在：${sessionId}`);
    this.name = "SessionNotFound";
  }
}

/** 模式不在场（404）：路径里的 `{modeId}` 或切换请求体里的 `mode` 查不到这个模式。 */
export class ModeNotFound extends StatusError {
  override get status(): number {
    return 404;
  }

  override get description(): string {
    return "模式不存在";
  }

  constructor(modeId: string) {
    super(`模式不存在：${modeId}`);
    this.name = "ModeNotFound";
  }
}

/** 会话已经不空（409）：开过 turn 的会话不能再换模式。 */
export class SessionModeNotEditable extends StatusError {
  override get status(): number {
    return 409;
  }

  override get description(): string {
    return "这个会话已经开始，模式不能再改";
  }

  constructor(message = "这个会话已经开始，模式不能再改；要换模式请新开一个会话。") {
    super(message);
    this.name = "SessionModeNotEditable";
  }
}

/** 这个模式不能删（409）：部署默认 / 内置保留 / 只剩这一个 / 不是会话当前用的那一个。 */
export class ModeNotDeletable extends StatusError {
  override get status(): number {
    return 409;
  }

  override get description(): string {
    return "这个模式不能删除";
  }

  constructor(message = "这个模式不能删除。") {
    super(message);
    this.name = "ModeNotDeletable";
  }
}
