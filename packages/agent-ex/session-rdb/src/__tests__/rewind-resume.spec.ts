// **rewind 之后还能不能继续写**：截断 → 再发一条 → agent 跑完 → 库里的 seq 仍然从 0 严格连续。
//
// 咬的是真机上那条报错：`gateway/internal: session event stream skipped seq 36`——它是宿主侧
// `eventItem`（`session-controller/src/history/listener.ts:113`）在读事件流时发现「下一个必需 seq 缺失」抛的。
// 库里出现洞，客户端就再也读不动这段历史。
//
// 与 `retry.spec` 的区别：那条只判「刚截断完」的 seq 连续（那时还没有新写入）。用户报的是**截断之后又写**
// 的那一段，所以这里必须让 agent 真的接着跑一轮。
import { SessionData, SessionId, type SessionEvent } from "@morlay/dsh-session/contract";
import { createSessionOf, describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { API_BASE, apiCall, jsonOf } from "./support/api.ts";
import { startHost, type Host } from "./support/e2e-host.ts";
import { waitFor } from "./support/wait.ts";
import { meta, turnLog } from "@morlay/dsh-session/testing";

/** 把 live 会话的缓冲排空，再从库里读（live 写路径是异步批量）。 */
async function flushAll(host: Host): Promise<void> {
  for (const live of host.ctx.sessions.list()) await host.ctx.sessions.flush(live);
}

/** 库里日志的 seq。 */
const seqsOf = (events: readonly SessionEvent[]): number[] => events.map((event) => event.seq);

/** 断言「从 0 严格连续」：洞就是 `skipped seq` 的来源。 */
function expectContiguous(seqs: readonly number[]): void {
  expect(seqs).toEqual(seqs.map((_, index) => index));
}

describe("rewind 之后继续写", () => {
  test(
    "截断到该轮之前，再发一条并跑完：库里 seq 仍从 0 连续（没有洞）",
    { timeout: 120_000 },
    async () => {
      const id = "rewind-resume";
      const host = await startHost({ apiSession: true, mockAgent: true });
      onTestFinished(() => host.dispose());
      const live = await createSessionOf(
        { sessionData: host.app.get(SessionData), sessions: host.ctx.sessions },
        SessionId(id),
        { meta: meta(id, "/work"), seed: [...turnLog(0, 1), ...turnLog(6, 2)] },
      );
      // 登记一个替身 agent：rewind 之后要断言它的 turn 游标跟着日志复位。
      const stub = host.agentDirectory.attach(live);
      stub.phase.lastTurn = 2;
      await host.ctx.sessions.flush(live);
      expectContiguous(seqsOf(await host.eventsOf(id)));

      // ① 就地截断到第二轮之前（该轮 `turn/start` 在 seq 6；rewind 的 atSeq **不含**切点）。
      await jsonOf(
        await apiCall(host.app, {
          method: "POST",
          path: API_BASE + "/sessions/" + id + "/rewind",
          body: { atSeq: 6 },
        }),
      );
      await flushAll(host);
      expectContiguous(seqsOf(await host.eventsOf(id)));
      // 保留段里最后一个 `turn/start` 是 turn 1：重放那一轮要用回 2，不能接着被截掉的 2 往下数成 3。
      expect(stub.phase.lastTurn, "活 agent 的 turn 游标跟着日志复位").toBe(1);

      // ② 截断之后继续写（等价于重放的那条被领取、或用户又发了一条）：
      // 直接在**这一条活会话**上追加，走到的是同一条 `appendBatch`。
      live.append("turn/start", { turn: 2 });
      await host.ctx.sessions.flush(live);
      const written = seqsOf(await host.eventsOf(id));
      expect(written, "截断之后继续写，库里的 seq 必须接着切点来（不是旧 head+1）").toEqual([
        0, 1, 2, 3, 4, 5, 6,
      ]);

      // ③ 等 agent 真的跑完（它会追加 turn/start … assistant … turn/end）。
      await waitFor(
        async () => {
          await flushAll(host);
          return seqsOf(await host.eventsOf(id));
        },
        (seqs) => seqs.length > 6,
        "重放 / 再发的那一轮落库",
      );
      await flushAll(host);
      const after = seqsOf(await host.eventsOf(id));
      // 这一条就是用户报的那个洞：只要这里不等比 0..N，事件流就读不动。
      expectContiguous(after);
    },
  );
});
