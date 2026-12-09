// 维护门：整理期间挡住写，整理结束放行（真机上「切走的会话还开着写句柄」正是它要处理的场景）。
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { createMaintenanceGate } from "../store/maintenance-gate.ts";

// 门是不是还关着：让「门放行」与一个已经 resolve 的 promise 赛跑——门没开时后者先到。
async function stillClosed(gate: ReturnType<typeof createMaintenanceGate>): Promise<boolean> {
  const raced = await Promise.race([
    gate.wait().then(() => "released" as const),
    Promise.resolve("pending" as const),
  ]);
  return raced === "pending";
}

describe("维护门", () => {
  test("不在维护时立即放行", async () => {
    const gate = createMaintenanceGate();
    await gate.wait();
  });

  test("进入维护后到达的写请求挂起，离开时放行", async () => {
    const gate = createMaintenanceGate();
    gate.enter();
    expect(await stillClosed(gate), "维护期间不该放行").toBe(true);
    gate.leave();
    await gate.wait();
  });

  test("嵌套 enter 按深度放行：里层没退出前不放行", async () => {
    const gate = createMaintenanceGate();
    gate.enter();
    gate.enter();
    gate.leave();
    expect(await stillClosed(gate), "还有一层没退出").toBe(true);
    gate.leave();
    await gate.wait();
  });

  test("多出来的 leave 不会误放行后面的维护", async () => {
    const gate = createMaintenanceGate();
    gate.leave();
    gate.enter();
    expect(await stillClosed(gate)).toBe(true);
    gate.leave();
    await gate.wait();
  });
});
