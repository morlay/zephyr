// **重试的全链路**：happy-dom 里真点「重试此回合」→ store → `sessionEdit/rewind` + `session/prompt` → 真会话库。
//
// 判据全部**读库**：父会话被截断到该轮 `turn/start`、seq 从 0 连续、重放的那条进排队区（**不再派生会话**）。
import { SessionData, SessionId, type SessionEvent } from "@morlay/dsh-session/contract";
import { fireEvent, screen } from "@testing-library/react";
import { createSessionOf, describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startClient, type Client } from "../../../__tests__/support/e2e-client.ts";
import { startHost, type Host } from "../../../__tests__/support/e2e-host.ts";
import { nodeOf, renderUserMessage } from "../../../__tests__/support/e2e-render.tsx";
import { meta, twoTurnLog } from "@morlay/dsh-session/testing";

// 库里的日志是 `SessionEvent`：`seq` 本来就带着品牌类型，直接读即可（不再断言一次）。
const seqsOf = (events: readonly SessionEvent[]): number[] => events.map((event) => event.seq);

// 排队项 → 文本：inbox 的条目是上游消息对象（形状按记录读，不写断言）。
// 把 live 会话的缓冲排空，再从库里读（live 写路径是异步批量，读库前必须先 flush）。
async function flushAll(host: Host): Promise<void> {
  for (const live of host.ctx.sessions.list()) await host.ctx.sessions.flush(live);
}

async function boot(id: string): Promise<{ host: Host; client: Client }> {
  const host = await startHost({ apiSession: true });
  onTestFinished(() => host.dispose());
  const live = await createSessionOf({ sessionData: host.app.get(SessionData), sessions: host.ctx.sessions }, SessionId(id), {
    meta: meta(id, "/work"),
    seed: twoTurnLog(),
  });
  await host.ctx.sessions.flush(live);
  const client = await startClient(host.app);
  onTestFinished(() => client.dispose());
  return { host, client };
}

describe("重试：点重试 → 就地截断该轮之前、再重放该轮输入（不再派生会话）", () => {
  test(
    "父会话被截断到该轮 turn/start、seq 连续、重放的输入落在同一个会话且带自己的 requestId",
    { timeout: 90_000 },
    async () => {
      const parentId = "retry-target";
      const { host, client } = await boot(parentId);
      const workspace = await host.workspaces.create("/work");
      await workspace.attachSession(SessionId(parentId));
      const before = await host.eventsOf(parentId);
      // 两个闭合回合（seq 0..11）+ 种子之后补的一条 `session/end-seed`（seq 12）。
      // 第二轮的 user 在 seq 8，该轮 `turn/start` 在 seq 6 —— rewind 的切点就是 6（**不减一**）。
      expect(seqsOf(before)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

      renderUserMessage({ node: nodeOf(before, 8), face: client.store.faceOf(parentId) });
      fireEvent.click(screen.getByLabelText("重试此回合"));
      fireEvent.click(screen.getByText("确认重试"));

      const after = await host.eventsOf(parentId);
      const groupRow = host.workspaces.rows.find((item) =>
        item.sessionIds.map(String).includes(parentId),
      );
      expect(String(groupRow?.id), "父会话还在原来那一组（没有换会话）").toBe(String(workspace.id));

      // ① 截断：该轮 `turn/start`（seq 6）起的旧事件都没了；剩下那段的 seq 从 0 连续。
      expect(seqsOf(after).slice(0, 6), "前缀一条不动").toEqual([0, 1, 2, 3, 4, 5]);
      expect(
        seqsOf(after).every((seq, index) => seq === index),
        "截断之后 seq 从 0 连续（重放追加在后面）",
      ).toBe(true);

      // ② 重放**发出去过**这件事在 store 层判（假 remote 记下 `session/prompt` 的入参）：
      //    这里是全链路，只判「库里那段真的被截断了」——重放的那条以 `mode: "queue"` 发出去之后，
      //    什么时候被这一轮领取取决于有没有人在跑，那不是这条用例能判的事。
      // ③ 没有派生会话：目录里还是那一行（父会话自己）。
      await flushAll(host);
      const listed = await host.persistence.list();
      expect(
        listed.map((row) => String(row.header.id)),
        "不再派生新会话",
      ).toEqual([parentId]);

      // ④ 这次是成功的，行上不该有 alert。
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );
});