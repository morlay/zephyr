// 用户批准：上游 `Approval` 经 `fromCordis` 接管。
import { ApprovalService as ApprovalServiceUpstream } from "@deepseek-ai/dsh-user-approval";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Approval } from "@morlay/dsh-permission/contract";

@Injectable()
export class ApprovalDefault extends fromCordis(Approval, ApprovalServiceUpstream, {
  deps: { sessionProjections: SessionProjections },
}) {
  // 上游 0.2.2 起 `Approval` 在 `[Service.init]` 里读 `sessionProjections` 登记审批投影。
}
