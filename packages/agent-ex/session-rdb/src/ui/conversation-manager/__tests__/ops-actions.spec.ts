// 运维动作区的入口判据（o5 + 压缩）：banner 什么时候出现、压缩按钮什么时候可用。
//
// 判据来自 `.agents/designs/20261123-对话管理页.md` 的「接口与契约」2 与「行为与边界」4-5：
// banner 只在「有历史会话没建索引」时出现；压缩按钮只在服务端说「值得压缩」时可用并显示可回收量。
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { opsActionsOf } from "../ops-actions.ts";
import type { LibraryStatus } from "../../shape.ts";

function statusOf(overrides: Partial<LibraryStatus> = {}): LibraryStatus {
  return {
    schemaVersion: 4,
    expectedSchemaVersion: 4,
    pendingMigrations: 0,
    unmigratedSessions: 0,
    vacuumRecommended: false,
    ...overrides,
  };
}

describe("运维动作区的入口判据", () => {
  test("没有待迁移：banner 不出现", () => {
    expect(opsActionsOf(statusOf()).banner).toEqual({ visible: false });
    // 读不到库状态（老宿主 / 形状不对）时同样不出现——不拿不确定的东西吓用户。
    expect(opsActionsOf(undefined).banner).toEqual({ visible: false });
  });

  test("有未建索引的会话 / 有待执行的迁移：banner 出现并带上数字", () => {
    expect(opsActionsOf(statusOf({ unmigratedSessions: 27 })).banner).toEqual({
      visible: true,
      sessions: 27,
      pendingMigrations: 0,
    });
    expect(opsActionsOf(statusOf({ pendingMigrations: 3 })).banner).toEqual({
      visible: true,
      sessions: 0,
      pendingMigrations: 3,
    });
  });

  test("不值得压缩：按钮不可用，也不显示可回收量", () => {
    expect(opsActionsOf(statusOf({ reclaimableBytes: 1024 })).compress).toEqual({ enabled: false });
    // 服务端说不值得（即便给了字节数）也不可用：判据只在服务端一处。
    expect(
      opsActionsOf(statusOf({ reclaimableBytes: 900 * 1024 * 1024, vacuumRecommended: false }))
        .compress,
    ).toEqual({ enabled: false });
    // PG 没有可回收口径（省略字段）：不可用。
    expect(opsActionsOf(statusOf({ vacuumRecommended: true })).compress).toEqual({
      enabled: false,
    });
  });

  test("值得压缩：按钮可用，旁边是可读的可回收量", () => {
    expect(
      opsActionsOf(statusOf({ vacuumRecommended: true, reclaimableBytes: 1536 * 1024 * 1024 }))
        .compress,
    ).toEqual({ enabled: true, reclaimable: "1.5 GB" });
    expect(
      opsActionsOf(statusOf({ vacuumRecommended: true, reclaimableBytes: 640 * 1024 * 1024 }))
        .compress,
    ).toEqual({ enabled: true, reclaimable: "640 MB" });
  });
});
