// 持久化面的两个成员：`persistenceId`（逻辑 store 的身份）与 `drainFlushed`（排空合并窗发 `session-persistence/flush`）。
//
// 判据都走公开面：身份来自打开后的后端（同一数据根重开同值），通知靠订阅 `flushed$` 看窗口里那一批什么时候发。
import { SessionId } from "@morlay/dsh-session/contract";
import { meta, oneTurnLogStepFirst } from "@morlay/dsh-session/testing";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { makeRoot, removeRoot, startAt, startHarness } from "../../__tests__/support/host.ts";
import { rdbOf } from "../../__tests__/support/impl.ts";

describe("落盘身份与 flush 通知", () => {
  test("persistenceId 是逻辑 store 的身份：与后端身份一致，同一数据根重开还是同一个值", async () => {
    const root = await makeRoot();
    onTestFinished(() => removeRoot(root));

    const first = await startAt(root);
    const persistence = rdbOf(first.app);
    await persistence.ready;
    const firstId = persistence.persistenceId;
    expect(firstId, "后端打开之后身份就有了").toBeDefined();
    expect(firstId, "身份就是后端那份 store 身份").toBe(persistence.backend.storeIdentity);
    await first.dispose();

    const second = await startAt(root);
    const reopened = rdbOf(second.app);
    await reopened.ready;
    expect(reopened.persistenceId, "同一个库重开：身份不变（派生缓存才敢跨实例复用）").toBe(
      firstId,
    );
    await second.dispose();
  });

  test("落盘变更聚成一批 `session-persistence/flush`，`drainFlushed()` 立即发出去（排空之后不再重发）", async () => {
    const harness = await startHarness();
    onTestFinished(() => harness.dispose());
    const persistence = rdbOf(harness.app);

    const batches: (readonly SessionId[])[] = [];
    const off = persistence.flushed$.on((ids) => {
      batches.push(ids);
    });
    onTestFinished(() => {
      off();
    });

    const handle = await persistence.create(meta("flush-notified", "/work"));
    await handle.append(oneTurnLogStepFirst());
    await handle.close();
    expect(batches, "合并窗（200 ms）还没到：此刻一批都没发").toEqual([]);

    persistence.drainFlushed();
    expect(batches, "同一会话的几次落盘合成一批（去重）").toEqual([[SessionId("flush-notified")]]);
    persistence.drainFlushed();
    expect(batches, "排过之后再调不重复发").toHaveLength(1);
  });
});
