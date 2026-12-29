// `notifications` 组的业务错误：状态码、业务编码与文档文案一处定义（`/api` 载体把它们转成统一错误体）。
//
// `code` 由类名派生（`NotificationNotFound` → `NOTIFICATION_NOT_FOUND`），所以每个类只写 `status`、`description` 与文案。
import { StatusError } from "@morlay/zephyr-app/api";

/** 通知不在场（404）：路径里的 `{itemId}` 查不到这条通知条目。 */
export class NotificationNotFound extends StatusError {
  override get status(): number {
    return 404;
  }

  override get description(): string {
    return "通知不存在";
  }

  constructor(itemId: string) {
    super(`通知不存在：${itemId}`);
    this.name = "NotificationNotFound";
  }
}

/** 这条通知不再接受回答（409）：不是提问条目，或已答 / 已跳过 / 已关闭 / 原会话的提问状态已变。 */
export class NotificationNotAnswerable extends StatusError {
  override get status(): number {
    return 409;
  }

  override get description(): string {
    return "通知不再接受回答";
  }

  constructor(message: string) {
    super(message);
    this.name = "NotificationNotAnswerable";
  }
}

/** 这条通知不能决定（409）：不是审批条目、审批已不在挂起，或装配没有网关。 */
export class NotificationNotDecidable extends StatusError {
  override get status(): number {
    return 409;
  }

  override get description(): string {
    return "这条通知不能决定";
  }

  constructor(message: string) {
    super(message);
    this.name = "NotificationNotDecidable";
  }
}
