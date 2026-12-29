// 通知列表的轮询行：起一个定时器定期 `refresh`，并**装上就拉一次**。
//
// 为什么是常驻行而不是面板里的 effect：系统通知要在用户没打开面板时也能弹（新通知 / 新待批准出现时），
// 面板只在自己挂载时补拉一次。卸载时清定时器（装配器会重挂本面，留着就是两个定时器）。
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";

import { NotificationsStore } from "./notifications.store.ts";

/** 轮询间隔（毫秒）：与消息中心状态同步的周期（宿主没有推送面，只有这条拉取）。 */
export const POLL_INTERVAL_MS = 5_000;

@Injectable()
export class NotificationsPoller implements OnInit, OnDispose {
  private readonly store = inject(NotificationsStore);

  private timer: ReturnType<typeof setInterval> | undefined;

  onInit(): void {
    // 装上就拉一次：打开页面立刻有未读计数与列表，不等第一个间隔。
    void this.store.refresh();
    this.timer = setInterval(() => {
      void this.store.refresh();
    }, POLL_INTERVAL_MS);
  }

  onDispose(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}
