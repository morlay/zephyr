// **截断之后的闭环**：两条动作都从 UI 起手，走完一整圈（真库 + 替身 agent 的 mock 回复）。
//
//   编辑（撤回）：点「编辑」→「撤回并编辑」→ 原文退回到输入框 → **由输入框发起 prompt** → 替身回一条 mock；
//   重试：点「重试」→「确认重试」→ **自动发起 prompt** → 替身回一条 mock。
//
// 判据全部读库（`host.eventsOf`）：
//   ① 截断生效：宿主从**这条消息自身的 seq** 算出切点，该轮之前的旧事件没了；
//   ② 那一轮的最后一条 `assistant/message` 是替身产出的（`MOCK_REPLY_PREFIX`），不是空跑；
//   ③ 编辑那一支：同一条原文在日志里只有一份（原文只回输入框，不重放）。
//
// 「整段 seq 严格连续」（真机那条 `gateway/internal: session event stream skipped seq N`）归服务端用例：
// `src/endpoint/__tests__/session-edit.spec.ts` 的「驻留会话」两条钉住「后缀占位之后重放写出的事件不撞车」。
import { SessionData, SessionId } from "@morlay/dsh-session/contract";
import type { SessionEvent } from "@morlay/dsh-session/contract";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { remoteNamespaceOf } from "@morlay/zephyr-app/ui";
import { fireEvent, screen } from "@testing-library/react";
import { createSessionOf, describe, expect, test } from "@morlay/session-rdb/testing";
import { onTestFinished } from "vitest";
import { startClient, type Client } from "../../../__tests__/support/e2e-client.ts";
import {
  MOCK_REPLY_PREFIX,
  startHost,
  userTextsOf,
  type Host,
} from "../../../__tests__/support/e2e-host.ts";
import { nodeOf, renderUserMessage } from "../../../__tests__/support/e2e-render.tsx";
import { waitFor } from "../../../__tests__/support/wait.ts";
import { meta, turnLog } from "@morlay/dsh-session/testing";

/** 库里日志的 seq。 */
const seqsOf = (events: readonly SessionEvent[]): number[] => events.map((event) => event.seq);

/** 最后一条 assistant 文本（判定「替身的回复真的落库了」）。 */
function lastAssistantText(events: readonly SessionEvent[]): string | undefined {
  for (const event of [...events].toReversed()) {
    if (event.type !== "assistant/message") continue;
    return event.data.message.content
      .filter((block) => block.type === "text")
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
  }
  return undefined;
}

/** 排空 live 缓冲再读库（live 写路径是异步批量）。 */
async function flushAll(host: Host): Promise<void> {
  for (const live of host.ctx.sessions.list()) await host.ctx.sessions.flush(live);
}

/**
 * 起两端：宿主装上游会话端点（`session/prompt` 可调）+ 替身 agent（会回 mock），客户端是真 store。
 * @param id - 会话 id。
 * @returns 宿主与客户端。
 */
async function boot(id: string): Promise<{ host: Host; client: Client }> {
  const host = await startHost({ apiSession: true, mockAgent: true });
  onTestFinished(() => host.dispose());
  const live = await createSessionOf(
    { sessionData: host.app.get(SessionData), sessions: host.ctx.sessions },
    SessionId(id),
    { meta: meta(id, "/work"), seed: [...turnLog(0, 1), ...turnLog(6, 2)] },
  );
  // 替身 agent 必须先登记：rewind 之后那一跳 `session/prompt` 要靠它 append 一整轮（含 mock 回复）。
  host.agentDirectory.attach(live);
  await host.ctx.sessions.flush(live);
  const client = await startClient(host.app);
  onTestFinished(() => client.dispose());
  return { host, client };
}

describe("截断之后的闭环（UI 起手 + 替身回复落库）", () => {
  test("重试：点一下就走完「截断 → 自动重发 → 回复落库」", { timeout: 120_000 }, async () => {
    const id = "closed-loop-retry";
    const { host, client } = await boot(id);
    const before = await host.eventsOf(id);
    // 最后一轮的用户输入（重放 / 退回输入框之后要原样再发的那一句）。种子文本不写死，从库里读。
    const target = userTextsOf(before).at(-1) ?? "";

    // 第二轮那条用户消息自身的 seq 是 8；它是本轮第一条用户消息，宿主因此退到前一轮 `turn/end`（5）之后。
    renderUserMessage({ node: nodeOf(before, 8), face: client.store.faceOf(id) });
    fireEvent.click(screen.getByLabelText("重试此回合"));
    fireEvent.click(screen.getByText("确认重试"));

    // 直到替身那条回复落库（这一轮是 store 自动发起的 prompt 换来的）。
    await waitFor(
      async () => {
        await flushAll(host);
        return await host.eventsOf(id);
      },
      (events) => (lastAssistantText(events) ?? "").startsWith(MOCK_REPLY_PREFIX),
      "重试之后替身真的回了一条",
    );
    await flushAll(host);
    const after = await host.eventsOf(id);

    // ① 截断生效：前缀一条不动，其余是重放之后新长出来的。
    expect(seqsOf(after).slice(0, 6)).toEqual([0, 1, 2, 3, 4, 5]);
    // ② 最后一条 assistant 是替身产出、且对的是重放进去的那条输入。
    const reply = lastAssistantText(after) ?? "";
    expect(reply.startsWith(MOCK_REPLY_PREFIX)).toBe(true);
    expect(reply.slice(MOCK_REPLY_PREFIX.length)).toContain(target);
  });

  test(
    "编辑（撤回）：原文退回输入框，再由输入框发出去，回复照样落库",
    { timeout: 120_000 },
    async () => {
      const id = "closed-loop-recall";
      const { host, client } = await boot(id);
      const before = await host.eventsOf(id);
      const target = userTextsOf(before).at(-1) ?? "";

      renderUserMessage({ node: nodeOf(before, 8), face: client.store.faceOf(id) });
      fireEvent.click(screen.getByLabelText("编辑"));
      fireEvent.click(screen.getByText("撤回并编辑"));

      // ① 原文退回到**同一个**会话的输入框（这是「编辑」那一半）。
      await waitFor(
        async () => client.composer.drafts,
        (drafts) => drafts.length > 0,
        "撤回之后原文回到输入框",
      );
      const draft = client.composer.drafts[0]?.text ?? "";
      expect(draft, "退回到输入框的是那一条原文").toContain(target);

      // ② 「由 input 发起 prompt」：输入框拿到的这句原样发出去（走的是与 composer 同一条 `session/prompt`）。
      // 按面上的方法表调（与 `ComposerStub.fork` 同一手法）：payload 是 wire 形状，不是本地品牌类型。
      const sessionFace = remoteNamespaceOf(client.app.get(RemoteClient), "session");
      const prompt = sessionFace?.["prompt"];
      if (typeof prompt !== "function") throw new Error("remote.session.prompt 还没挂上");
      await Reflect.apply(prompt, sessionFace, [
        {
          sessionId: id,
          requestId: crypto.randomUUID(),
          mode: "queue",
          content: [{ type: "text", text: draft }],
        },
        new AbortController().signal,
      ]);

      await waitFor(
        async () => {
          await flushAll(host);
          return await host.eventsOf(id);
        },
        (events) => (lastAssistantText(events) ?? "").startsWith(MOCK_REPLY_PREFIX),
        "由输入框发出去的那一条，替身回了",
      );
      await flushAll(host);
      const after = await host.eventsOf(id);

      expect(
        userTextsOf(after).filter((text) => text === target),
        "同一条原文在日志里只有一份",
      ).toHaveLength(1);
    },
  );
});
