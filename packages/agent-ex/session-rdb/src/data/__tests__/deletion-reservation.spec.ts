// 契约的删除预留（上游 0.4 的 `SessionPersistence.capabilities` / `reserveDeletion`）：本后端明确拒绝。
//
// 判据：前缀共享让单个会话的事件行删不掉（与上游 SQLite 后端同口径）。删除会话走管理面
// `deleteSession`（只删桥接行），孤儿事件行交给「整理数据」回收。
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { SessionId } from "@morlay/dsh-session/contract";
import { mount } from "../../__tests__/support/base.ts";

describe("删除预留", () => {
  test("本后端不支持：capabilities 报 delete: false，reserveDeletion 按上游契约码拒绝", async () => {
    const mounted = await mount();
    try {
      expect(mounted.persistence.capabilities()).toEqual({ delete: false });
      await expect(
        mounted.persistence.reserveDeletion(SessionId("deletion-not-reservable")),
      ).rejects.toMatchObject({ code: "SESSION_DELETE_UNSUPPORTED" });
    } finally {
      await mounted.dispose();
    }
  });
});
