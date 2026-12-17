// **撤回的全链路**：happy-dom 里真点「编辑」→「撤回并编辑」→ store → `POST /sessions/{sessionId}/rewind` → 真会话库。
//
// 判据全部**读库**：会话**被就地截断**到宿主从「这条消息自身的 seq」算出的切点（不再派生新会话）、
// 原文回到同一个会话的输入框、且**不重放**（原文只该在草稿里有一份）。
import { SessionData, SessionId, type SessionEvent } from "@morlay/dsh-session/contract";
import { fireEvent, screen } from "@testing-library/react";
import { UiConversationClient } from "@morlay/dsh-conversation/contract";
import { vi } from "vitest";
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
  const live = await createSessionOf(
    { sessionData: host.app.get(SessionData), sessions: host.ctx.sessions },
    SessionId(id),
    {
      meta: meta(id, "/work"),
      seed: [...seed],
    },
  );
  await host.ctx.sessions.flush(live);
  const client = await startClient(host.app);
  onTestFinished(() => client.dispose());
  return { host, client };
}

describe("撤回：点编辑 → 撤回并编辑（就地截断，不再派生会话）", () => {
  test(
    "会话被截断到首轮之前、原文回到**同一个**会话的输入框、不重放",
    {
      timeout: 90_000,
    },
    async () => {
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
      expect(
        listed.map((row) => String(row.header.id)),
        "不再派生新会话",
      ).toEqual([parentId]);
      // ③ **不重放**：原文只回输入框（重放会让同一份内容在日志与草稿里各有一份）。
      expect(userTextsOf(after)).toEqual([]);
      // ④ 草稿回填到**同一个**会话的输入框。
      expect(client.composer.drafts).toEqual([{ sessionId: parentId, text: "turn 1 input" }]);
      // ⑤ 队列里没有指向墓碑的项（截断之后没有任何待发残留）。
      expect(queueOf(host, parentId) ?? [], "排队区该空").toEqual([]);
      // ⑥ 这次是成功的，行上不该有 alert。
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );
});

// 真机事故的形态：**带附件的消息点「重试」**。
//
// 重放的那条内容投不回 wire（日志里的附件是引用，`prompt` 只收 base64 / 上传回执），所以「重放不了」这条判据
// 必须跑在**截断之前**：判在之后的话，撤回会把那条消息连同它的附件一起软删，用户看到的是「会话已撤回，但收尾失败」，
// 原文也不在输入框里。这里判的是库：一条事件都没少。
describe("重试带附件的消息：拒绝在截断之前，消息与附件都还在", () => {
  test(
    "alert 里是 SESSION_EDITOR_UNREPLAYABLE，日志一条事件都没少",
    { timeout: 90_000 },
    async () => {
      const parentId = "retry-with-image";
      const { host, client } = await boot(parentId, logWithImage());
      const before = await host.eventsOf(parentId);
      // 第 2 轮那条用户消息（`turnLog(6, 2)` 里 seq 8 的那条）带着一张图。
      expect(nodeOf(before, 8).data.content, "这是那条带图的消息").toHaveLength(2);

      renderUserMessage({ node: nodeOf(before, 8), face: client.store.faceOf(parentId) });
      fireEvent.click(screen.getByLabelText("重试此回合"));
      fireEvent.click(screen.getByText("确认重试"));

      const alert = await waitFor(
        () => screen.queryByRole("alert")?.textContent ?? null,
        (text) => text !== null,
        "失败提示出现",
      );
      expect(alert, "码指名道姓").toContain("SESSION_EDITOR_UNREPLAYABLE");

      await flushAll(host);
      expect(seqsOf(await host.eventsOf(parentId)), "一行都没动").toEqual(seqsOf(before));
      expect(client.store.faceOf(parentId).lastFailure()?.code, "失败也带码").toBe(
        "SESSION_EDITOR_UNREPLAYABLE",
      );
      expect(client.composer.prompts, "没有重放").toEqual([]);
    },
  );
});

// 一条带附件图片的用户消息（形状与上游 `user/message` 一致：图片块是引用 `attachment.attachmentId`）。
function logWithImage(): readonly SessionEvent[] {
  const image = {
    type: "image",
    attachment: {
      attachmentId: "sha256:" + "b".repeat(64),
      mediaType: "image/png",
      bytes: 10,
      width: 1,
      height: 1,
    },
  };
  return threeTurnLog().map((event) => {
    if (event.type !== "user/message" || event.seq !== 8) return event;
    // 附件 part 的类型在上游 `@deepseek-ai/dsh-attachment/types`（会话事件那个闭包里没有它）：
    // 用例只关心「写进库里的载荷长这样」，所以在这里把形状钉成事件。
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 见上：跨包的 part 联合不在会话事件类型里
    return {
      ...event,
      data: { ...event.data, content: [...event.data.content, image] },
    } as SessionEvent;
  });
}

// 撤回之后**图片要回到输入框**：真 client → 真 store → 真 wire → 真库，附件回填面用替身（线上由
// `provideConversationUi()` 那一行提供 `uiConversation`，取字节走 `imageUrl` 给的浏览器 URL）。
describe("撤回带图片的消息：图片重建成草稿附件挂回输入框", () => {
  test(
    "点编辑 → 撤回并编辑：文本进草稿位，图片进 addAttachments",
    { timeout: 90_000 },
    async () => {
      const parentId = "recall-with-image";
      const host = await startHost({ apiSession: true });
      onTestFinished(() => host.dispose());
      const live = await createSessionOf(
        { sessionData: host.app.get(SessionData), sessions: host.ctx.sessions },
        SessionId(parentId),
        { meta: meta(parentId, "/work"), seed: [...logWithImage()] },
      );
      await host.ctx.sessions.flush(live);
      const calls: string[] = [];
      const client = await startClient(host.app, [
        {
          provide: UiConversationClient,
          useValue: {
            imageUrl: async (_sessionId: unknown, ref: { readonly attachmentId: string }) => {
              calls.push(ref.attachmentId);
              return "blob:withdrawn-image";
            },
          },
        },
      ]);
      onTestFinished(() => client.dispose());
      vi.stubGlobal(
        "fetch",
        async () =>
          await Promise.resolve(
            new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })),
          ),
      );

      const before = await host.eventsOf(parentId);
      renderUserMessage({ node: nodeOf(before, 8), face: client.store.faceOf(parentId) });
      fireEvent.click(screen.getByLabelText("编辑"));
      fireEvent.click(screen.getByText("撤回并编辑"));

      await waitFor(
        () => client.composer.attached.length,
        (count) => count > 0,
        "图片被挂回输入框",
      );

      expect(calls, "按引用取回那张图（内容寻址的 sha256 id）").toEqual([
        "sha256:" + "b".repeat(64),
      ]);
      expect(client.composer.created, "交给上游造草稿附件").toEqual([
        { sessionId: parentId, files: ["image.png"], uploadImages: true },
      ]);
      expect(client.composer.attached, "挂回输入框的就是造出来的那个").toEqual([["draft-0"]]);
      expect(client.composer.drafts, "文本照旧回填").toEqual([
        { sessionId: parentId, text: "turn 2 input" },
      ]);
      expect(screen.queryByRole("alert"), "没有失败").toBeNull();
    },
  );
});
// 二分用：**绕开渲染面**直接调 face，把「按钮门槛 / 传参」与「首轮 → 切点 0」分开。
describe("撤回首轮第一条（绕开 UI，直接调 face）", () => {
  test(
    "face.recall 交的是消息自身的 seq，日志整段被撤（切点退到 0）",
    {
      timeout: 90_000,
    },
    async () => {
      const parentId = "recall-direct";
      const { host, client } = await boot(parentId);
      const before = await host.eventsOf(parentId);
      expect(seqsOf(before)).toHaveLength(19);

      const face = client.store.faceOf(parentId);
      // 2 = 首轮那条用户消息自己的 seq（0 是 `turn/start`，不是可撤的消息）。
      const ok = await face.recall({ eventSeq: 2 });
      expect(ok, "动作报生效，失败码：" + JSON.stringify(face.lastFailure())).toBe(true);

      await flushAll(host);
      const after = await host.eventsOf(parentId);
      expect(seqsOf(after), "整段被软删（读不到）").toEqual([]);
      expect(face.lastFailure(), "没有失败").toBeUndefined();
    },
  );
});
