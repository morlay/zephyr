// `notifications` 组的宿主实现：把 REST 契约的六个操作翻成 `Notifications` 服务的调用，并把这一组挂到
// `/api` 的载体上（`ApiRouter.attach`；卸载时摘掉自己的路由）。
//
// 列表是一条 `items`（服务自己会先与网关挂起项对账）；作答 / 忽略 / 关闭只对提问条目有效、决定只对审批
// 条目有效——按 kind 不匹配时服务抛错，这里翻成 409。
//
// 载体是**可选**注入：没有 `/api` 载体的装配（headless / 纯服务）不挂路由；服务本体是必需注入。
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import { ApiRouter, noContent, ok, type ApiResult } from "@morlay/zephyr-app/api";
import {
  NotificationId,
  Notifications,
  type NotificationAnswerItem,
  type NotificationRecord,
} from "@morlay/notifications/contract";
import {
  NotificationNotAnswerable,
  NotificationNotDecidable,
  NotificationNotFound,
  NotificationsEndpoint,
  type ApprovalDecisionBody,
  type NotificationAnswerBody,
  type NotificationItem,
  type NotificationsListValue,
} from "@morlay/notifications/endpoint";

/** wire 上的答案批次 → 宿主端口的答案批次（`custom: undefined` 不算字段）。 */
function answerItemsOf(
  answers: NotificationAnswerBody["answers"],
): readonly NotificationAnswerItem[] {
  return answers.map((item) => ({
    id: item.id,
    selected: item.selected,
    ...(item.custom === undefined ? {} : { custom: item.custom }),
  }));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Injectable()
export class NotificationsEndpointDefault
  extends NotificationsEndpoint
  implements OnInit, OnDispose
{
  private readonly notifications = inject(Notifications);

  private readonly router = inject.optional(ApiRouter);

  // 注销函数：`attach` 的返回（卸载时把这一组的路由摘掉）。
  private detach: (() => void) | undefined;

  onInit(_ctx: Context): void {
    const router = this.router;
    // 没有 `/api` 载体的装配（headless / 纯服务）：这一行不挂路由，其余装配照常。
    if (router === undefined) return;
    this.detach = router.attach(NotificationsEndpoint, this);
  }

  onDispose(): void {
    const detach = this.detach;
    this.detach = undefined;
    if (detach !== undefined) detach();
  }

  override async list(_params: {}): Promise<ApiResult<NotificationsListValue>> {
    return ok({ items: await this.notifications.list() });
  }

  override async answer(params: {
    itemId: string;
    body: NotificationAnswerBody;
  }): Promise<ApiResult<NotificationItem>> {
    const id = NotificationId(params.itemId);
    await this.requireRecord(id);
    try {
      return ok(await this.notifications.answer(id, answerItemsOf(params.body.answers)));
    } catch (error: unknown) {
      throw new NotificationNotAnswerable(messageOf(error));
    }
  }

  override async ignore(params: { itemId: string }): Promise<ApiResult<NotificationItem>> {
    const id = NotificationId(params.itemId);
    await this.requireRecord(id);
    try {
      return ok(await this.notifications.ignore(id));
    } catch (error: unknown) {
      throw new NotificationNotAnswerable(messageOf(error));
    }
  }

  override async close(params: { itemId: string }): Promise<ApiResult<NotificationItem>> {
    const id = NotificationId(params.itemId);
    await this.requireRecord(id);
    try {
      return ok(await this.notifications.close(id));
    } catch (error: unknown) {
      throw new NotificationNotAnswerable(messageOf(error));
    }
  }

  override async read(params: { itemId: string }): Promise<ApiResult<NotificationItem>> {
    const id = NotificationId(params.itemId);
    await this.requireRecord(id);
    return ok(await this.notifications.markRead(id));
  }

  override async decide(params: {
    itemId: string;
    body: ApprovalDecisionBody;
  }): Promise<ApiResult<void>> {
    const id = NotificationId(params.itemId);
    await this.requireRecord(id);
    try {
      await this.notifications.decide(id, params.body.decision);
    } catch (error: unknown) {
      // 非审批条目 / 已不在挂起 / 没有网关都抛普通 Error：这里翻成 409。
      throw new NotificationNotDecidable(messageOf(error));
    }
    return noContent();
  }

  // 条目在不在场：不在 → 404（契约方法对未知 id 抛普通 Error，翻译在这里）。
  // wire 上的 `itemId` 是裸字符串，在这里铸成品牌；查找按品牌相等，不字符串化。
  private async requireRecord(id: NotificationId): Promise<NotificationRecord> {
    const record = (await this.notifications.list()).find((item) => item.id === id);
    if (record === undefined) throw new NotificationNotFound(id);
    return record;
  }
}
