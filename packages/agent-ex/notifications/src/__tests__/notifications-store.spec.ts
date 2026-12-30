// 通知条目的存储读面：两种 kind 的解析、旧记录（没有 kind）按提问读、坏记录整条作废；
// 以及域版本（`version: 2` + `compatibleVersions: [1]`：v1 记录照读、不写迁移脚本）。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { NotificationId } from "@morlay/notifications/contract";
import { notificationsDomainSpec, parseRecord } from "../notifications-store.ts";

/** 一条 v1 的提问记录（没有 `kind`：旧版本写下的形状）。 */
const OLD_QUESTION = {
  sessionId: "s-1",
  questions: [{ id: "q1", question: "要发布吗？" }],
  state: "pending",
  createdAt: 1_000,
  read: false,
};

/** 一条审批记录（kind: approval）。 */
const APPROVAL = {
  kind: "approval",
  sessionId: "s-1",
  workspaceId: "w-1",
  workspaceTitle: "工作区甲",
  state: "approved",
  createdAt: 2_000,
  read: true,
  toolName: "bash",
  callId: "call-9",
  reason: "要跑一条命令",
  target: { agentId: "s-1", event: "approval/request", callId: "call-9" },
  decision: "allowed-once",
};

describe("通知条目的存储读面", () => {
  test("旧记录（没有 kind）读成 kind: question，id 就是表里的键", () => {
    const record = parseRecord(OLD_QUESTION, NotificationId("call-1"));
    expect(record).toEqual({
      kind: "question",
      id: "call-1",
      sessionId: "s-1",
      state: "pending",
      questions: [{ id: "q1", question: "要发布吗？" }],
      createdAt: 1_000,
      read: false,
    });
  });

  test("审批记录整条读出来（含工作区、决定目标与结果）", () => {
    const record = parseRecord(APPROVAL, NotificationId("approval:a-1"));
    expect(record).toEqual({
      kind: "approval",
      id: "approval:a-1",
      sessionId: "s-1",
      workspaceId: "w-1",
      workspaceTitle: "工作区甲",
      state: "approved",
      createdAt: 2_000,
      read: true,
      toolName: "bash",
      callId: "call-9",
      reason: "要跑一条命令",
      target: { agentId: "s-1", event: "approval/request", callId: "call-9" },
      decision: "allowed-once",
    });
  });

  test("坏记录整条作废：缺字段 / state 不属于该 kind / kind 不认识", () => {
    expect(parseRecord({}, NotificationId("call-x"))).toBeUndefined();
    // 提问记录用审批态：整条不合法（两种 kind 的 state 各管各的）。
    expect(
      parseRecord({ ...OLD_QUESTION, state: "approved" }, NotificationId("call-x")),
    ).toBeUndefined();
    // 审批记录缺 target。
    const { target: _dropped, ...noTarget } = APPROVAL;
    expect(parseRecord(noTarget, NotificationId("approval:x"))).toBeUndefined();
    // 不认识的 kind。
    expect(
      parseRecord({ ...OLD_QUESTION, kind: "email" }, NotificationId("call-x")),
    ).toBeUndefined();
  });

  test("域版本：当前 2，放行 v1 的旧记录（不写迁移脚本）", () => {
    expect(notificationsDomainSpec.version).toBe(2);
    expect(notificationsDomainSpec.compatibleVersions).toEqual([1]);
  });
});
