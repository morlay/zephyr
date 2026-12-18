// 上游审批卡片（client 行）：`approval/request` 事件 → 会话里的批准/拒绝面。
//
// inject：`sessions` / `remote` / `uiSession` / `slots` / `locale`。审批请求靠 `remote.$on('approval/request')`
// 到达；宿主还没有这个事件源时它只是不弹卡片，不影响装配。
import * as UiApprovalPlugin from "@deepseek-ai/dsh-client-ui-approval/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiSession } from "./ui-session.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class ApprovalSlot extends fromCordis(UiApprovalPlugin, {
  deps: {
    sessions: SessionController,
    remote: RemoteClient,
    uiSession: UiSession,
    slots: Slots,
    locale: Locale,
  },
}) {}
