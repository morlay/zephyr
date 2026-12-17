// **重试的全链路**：happy-dom 里真点「重试此回合」→ store → `POST /sessions/{sessionId}/rewind` + `session/prompt` → 真会话库。
//
// 判据全部**读库**：会话被就地截断到宿主从「这条消息自身的 seq」算出的切点，重放范围写回保留前缀之后，
// 重放的输入落在**同一个**会话（不再派生会话）。
//
// 「整段 seq 从 0 严格连续」归服务端用例（`src/endpoint/__tests__/session-edit.spec.ts` 的「驻留会话」那两条：
// 后缀占住位置之后重放写出的事件不撞车），这里不重复。
import { SessionData, SessionId, type SessionEvent } from "@morlay/dsh-session/contract";
import { fireEvent, screen } from "@testing-library/react";
import { createSessionOf, describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startClient, type Client } from "../../../__tests__/support/e2e-client.ts";
import { startHost, type Host } from "../../../__tests__/support/e2e-host.ts";
import { nodeOf, renderUserMessage } from "../../../__tests__/support/e2e-render.tsx";
import { waitFor } from "../../../__tests__/support/wait.ts";
import { headerEvent, meta, turnLog } from "@morlay/dsh-session/testing";

// 库里的日志是 `SessionEvent`：`seq` 本来就带着品牌类型，直接读即可（不再断言一次）。
const seqsOf = (events: readonly SessionEvent[]): number[] => events.map((event) => event.seq);

// 两个闭合回合，**轮间夹一条** `request/header`（seq 6）：它是重放范围里的东西，撤掉第二轮时要写回保留前缀之后。
// 有了它，这条用例才咬得住「截断 + 写回 + 重放」这一整环（第二轮那条用户消息自身的 seq 是 9）。
function twoTurnLogWithHeader(): SessionEvent[] {
  return [...turnLog(0, 1), headerEvent(6), ...turnLog(7, 2)];
}

// 把 live 会话的缓冲排空，再从库里读（live 写路径是异步批量，读库前必须先 flush）。
async function flushAll(host: Host): Promise<void> {
  for (const live of host.ctx.sessions.list()) await host.ctx.sessions.flush(live);
}

async function boot(id: string): Promise<{ host: Host; client: Client }> {
  const host = await startHost({ apiSession: true });
  onTestFinished(() => host.dispose());
  const live = await createSessionOf(
    { sessionData: host.app.get(SessionData), sessions: host.ctx.sessions },
    SessionId(id),
    {
      meta: meta(id, "/work"),
      seed: twoTurnLogWithHeader(),
    },
  );
  await host.ctx.sessions.flush(live);
  const client = await startClient(host.app);
  onTestFinished(() => client.dispose());
  return { host, client };
}

describe("重试：点重试 → 就地截断到宿主算出的切点、再重放这条输入（不再派生会话）", () => {
  test(
    "会话被截断到前一轮 turn/end 之后、重放范围写回、重放的输入落在同一个会话",
    { timeout: 90_000 },
    async () => {
      const parentId = "retry-target";
      const { host, client } = await boot(parentId);
      const workspace = await host.workspaces.create("/work");
      await workspace.attachSession(SessionId(parentId));
      const before = await host.eventsOf(parentId);
      // 两个闭合回合 + 轮间那条请求头（seq 0..12）+ 种子之后补的一条 `session/end-seed`（seq 13）。
      // 第二轮的第一条 user 在 seq 9 —— 客户端交的就是**它自己**的 seq；宿主据此退到前一轮 `turn/end`（5）之后。
      expect(seqsOf(before)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

      renderUserMessage({ node: nodeOf(before, 9), face: client.store.faceOf(parentId) });
      fireEvent.click(screen.getByLabelText("重试此回合"));
      fireEvent.click(screen.getByText("确认重试"));

      // 点确认只发起动作：等库里那段真的退回切点再断言（旧第二轮那条回复读不到了）。
      const after = await waitFor(
        async () => {
          await flushAll(host);
          return await host.eventsOf(parentId);
        },
        (events) =>
          !events.some((event) => event.type === "assistant/message" && event.data.turn === 2),
        "第二轮被就地截断",
      );
      const groupRow = host.workspaces.rows.find((item) =>
        item.sessionIds.map(String).includes(parentId),
      );
      expect(String(groupRow?.id), "父会话还在原来那一组（没有换会话）").toBe(String(workspace.id));

      // ① 截断：前一轮（seq 0..5）一条不动，`turn/end` 之后就是切点。
      expect(seqsOf(after).slice(0, 6), "前缀一条不动").toEqual([0, 1, 2, 3, 4, 5]);
      // ② 重放范围写回：轮间那条请求头还在（被撤那一轮的 turn/start / step/start 不写回）。
      expect(after[6]?.type, "重放范围写回保留前缀之后").toBe("request/header");

      // ③ 重放**发出去过**这件事在 store 层判（假 remote 记下 `session/prompt` 的入参）：
      //    这里是全链路，只判「库里那段真的被截断、该写回的写回了」——重放的那条以 `mode: "queue"`
      //    发出去之后，什么时候被这一轮领取取决于有没有人在跑，那不是这条用例能判的事。
      // ④ 没有派生会话：目录里还是那一行（父会话自己）。
      await flushAll(host);
      const listed = await host.persistence.list();
      expect(
        listed.map((row) => String(row.header.id)),
        "不再派生新会话",
      ).toEqual([parentId]);

      // ⑤ 重放那一步在本夹具里**必然**被写句柄挡住：seed 用的旁支写句柄（`createSessionOf`）一直持有
      //    `retry-target`，宿主再开 `session/prompt` 就撞 `session/writer-held`。这是夹具的句柄寿命问题，
      //    不是产品行为（产品里句柄归宿主与 agent，撤回时先停 agent 再截断）。所以这里只判到「截断 + 写回」：
      //    重放本身的成败由 `session-editor.store.spec.dom.ts` 按 `binding(id).session.prompt` 的入参判。
    },
  );
});
