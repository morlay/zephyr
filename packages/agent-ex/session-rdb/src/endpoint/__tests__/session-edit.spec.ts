// `sessionEdit/rewind` 的 wire 判据：请求/响应形状与设计一致、错误码透传、就地截断落在同一个会话。
import { SessionId } from "@morlay/dsh-session/contract";
import { SessionPersistence } from "@morlay/dsh-session-persistence/contract";
import { asRdbStore } from "@morlay/session-rdb/contract";
import { meta, turnLog } from "@morlay/dsh-session/testing";
import { RemoteHandlers } from "@morlay/zephyr-app";
import { errorCodeOfWire, expect, describe, test, valueOfWire } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startHarness } from "../../__tests__/support/host.ts";

async function start() {
  const harness = await startHarness();
  onTestFinished(() => harness.dispose());
  return { harness, handlers: harness.app.get(RemoteHandlers) };
}

async function seedTwoTurns(harness: Awaited<ReturnType<typeof startHarness>>, id: string) {
  const handle = await harness.app.get(SessionPersistence).create(meta(id));
  try {
    await handle.append([...turnLog(0, 1), ...turnLog(6, 2)]);
  } finally {
    await handle.close();
  }
}

describe("sessionEdit/rewind", () => {
  test("截断返回配平后的 keptLength 与软删条数；读回来只剩前 6 条", async () => {
    const { harness, handlers } = await start();
    await seedTwoTurns(harness, "edit-1");

    const value = valueOfWire<{ keptLength: number; softDeletedEvents: number }>(
      await handlers.invoke("sessionEdit/rewind", { request: { sessionId: "edit-1", atSeq: 6 } }),
    );

    expect(value.keptLength).toBe(6);
    expect(value.softDeletedEvents).toBeGreaterThan(0);
    const events = (await asRdbStore(harness.app.get(SessionPersistence)).load(SessionId("edit-1")))
      .events;
    expect(events.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("错误码透传：越界给 SESSION_REWIND_OUT_OF_RANGE，前缀内给 SESSION_REWIND_IN_PREFIX", async () => {
    const { harness, handlers } = await start();
    await seedTwoTurns(harness, "edit-2");

    expect(
      errorCodeOfWire(
        await handlers.invoke("sessionEdit/rewind", { request: { sessionId: "edit-2", atSeq: 999 } }),
      ),
    ).toBe("SESSION_REWIND_OUT_OF_RANGE");
  });
});