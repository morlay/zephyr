// **撤回的全链路**：happy-dom 里真点「编辑」→「撤回并编辑」→ store → `sessionEdit/rewind` → 真会话库。
//
// 判据全部**读库**：会话**被就地截断**到宿主从「这条消息自身的 seq」算出的切点（不再派生新会话）、
// 原文回到同一个会话的输入框、且**不重放**（原文只该在草稿里有一份）。
import { SessionData, SessionId, type SessionEvent } from "@morlay/dsh-session/contract";
import { fireEvent, screen } from "@testing-library/react";
import { createSessionOf, describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startClient, type Client } from "../../../__tests__/support/e2e-client.ts";
import { queueOf, startHost, userTextsOf, type Host } from "../../../__tests__/support/e2e-host.ts";
import { nodeOf, renderUserMessage } from "../../../__tests__/support/e2e-render.tsx";
import { waitFor } from "../../../__tests__/support/wait.ts";
import { meta, turnLog } from "@morlay/dsh-session/testing";

// 三个闭合回合，每回合 6 条事件（turn/start … turn/end）。
function threeTurnLog() {
  return [...turnLog(0, 1), ...turnLog(6, 2), ...turnLog(12, 3)];
}


// 库里的日志是 `SessionEvent`：`seq` 本来就带着品牌类型，直接读即可（不再断言一次）。
const seqsOf = (events: readonly SessionEvent[]): number[] => events.map((event) => event.seq);

// 把 live 会话的缓冲排空，再从库里读（live 写路径是异步批量，读库前必须先 flush）。
async function flushAll(host: Host): Promise<void> {
  for (const live of host.ctx.sessions.list()) await host.ctx.sessions.flush(live);
}

async function boot(
  id: string,
  seed: readonly SessionEvent[] = threeTurnLog(),
): Promise<{ host: Host; client: Client }> {
  const host = await startHost({ apiSession: true });
  onTestFinished(() => host.dispose());
  const live = await createSessionOf({ sessionData: host.app.get(SessionData), sessions: host.ctx.sessions }, SessionId(id), {
    meta: meta(id, "/work"),
    seed: [...seed],
  });
  await host.ctx.sessions.flush(live);
  const client = await startClient(host.app);
  onTestFinished(() => client.dispose());
  return { host, client };
}

describe("撤回：点编辑 → 撤回并编辑（就地截断，不再派生会话）", () => {
  test("会话被截断到首轮之前、原文回到**同一个**会话的输入框、不重放", {
    timeout: 90_000,
  }, async () => {
    const parentId = "recall-target";
    const { host, client } = await boot(parentId);
    const before = await host.eventsOf(parentId);
    // 三轮（seq 0..17）+ 上游补的一条 `session/end-seed`（seq 18）。
    expect(seqsOf(before)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
    ]);
    // 基线：截断之前排队区是空的。
    expect(queueOf(host, parentId) ?? []).toEqual([]);

    // 撤**首轮第一条**消息（它自身的 seq 是 2）：首轮没有上一轮，宿主因此把切点退到 0（整段被撤）。
    renderUserMessage({ node: nodeOf(before, 2), face: client.store.faceOf(parentId) });
    fireEvent.click(screen.getByLabelText("编辑"));
    fireEvent.click(screen.getByText("撤回并编辑"));

    // 动作是异步的（点确认只发起）：等库里那段真的空了再断言，别读在半路。
    await waitFor(
      async () => {
        await flushAll(host);
        return seqsOf(await host.eventsOf(parentId));
      },
      (seqs) => seqs.length === 0,
      "整段被软删（首轮 → 切点 0）",
    );
    await flushAll(host);
    const after = await host.eventsOf(parentId);

    // ① 就地截断：整段都被撤掉（切点 0），日志里一条旧事件都不剩。
    expect(client.store.faceOf(parentId).lastFailure(), "动作没报失败").toBeUndefined();
    expect(seqsOf(after), "撤到第一轮之前 = 整段被撤").toEqual([]);
    // ② 没有派生会话：目录里还是那一行。
    const listed = await host.persistence.list();
    expect(listed.map((row) => String(row.header.id)), "不再派生新会话").toEqual([parentId]);
    // ③ **不重放**：原文只回输入框（重放会让同一份内容在日志与草稿里各有一份）。
    expect(userTextsOf(after)).toEqual([]);
    // ④ 草稿回填到**同一个**会话的输入框。
    expect(client.composer.drafts).toEqual([{ sessionId: parentId, text: "turn 1 input" }]);
    // ⑤ 队列里没有指向墓碑的项（截断之后没有任何待发残留）。
    expect(queueOf(host, parentId) ?? [], "排队区该空").toEqual([]);
    // ⑥ 这次是成功的，行上不该有 alert。
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
// 二分用：**绕开渲染面**直接调 face，把「按钮门槛 / 传参」与「首轮 → 切点 0」分开。
describe("撤回首轮第一条（绕开 UI，直接调 face）", () => {
  test("face.recall 交的是消息自身的 seq，日志整段被撤（切点退到 0）", {
    timeout: 90_000,
  }, async () => {
    const parentId = "recall-direct";
    const { host, client } = await boot(parentId);
    const before = await host.eventsOf(parentId);
    expect(seqsOf(before)).toHaveLength(19);

    const face = client.store.faceOf(parentId);
    // 2 = 首轮那条用户消息自己的 seq（0 是 `turn/start`，不是可撤的消息）。
    const ok = await face.recall(["turn 1 input"], 2);
    expect(ok, "动作报生效，失败码：" + JSON.stringify(face.lastFailure())).toBe(true);

    await flushAll(host);
    const after = await host.eventsOf(parentId);
    expect(seqsOf(after), "整段被软删（读不到）").toEqual([]);
    expect(face.lastFailure(), "没有失败").toBeUndefined();
  });
});
