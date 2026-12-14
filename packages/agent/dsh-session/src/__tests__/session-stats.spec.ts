// `sessionStats` 投影（上游 `session-stats`）：整条日志的轮数 / 步数与 LLM、工具、首字、解码的墙钟时长。
//
// 为什么值得钉：客户端的 `ui-chat` 用它渲染输入区下方那两枚统计 pills（`activity` / `usage`），
// 而两枚 pill 都是**有数据才渲染**（`steps === 0` / token 全零就返回 null）。投影没注册时它们退回
// 「窗口内节点」的估算——翻页与压缩之后只统计到一段，界面上就表现为"时长 / ttft / tps 都没有"。
import { AppEnv } from "@morlay/zephyr-app";
import { createTestingAppEnv } from "@morlay/zephyr-app/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildSessionHeader,
  checkSessionLog,
  SessionId,
  SessionLogOffset,
} from "@deepseek-ai/dsh-session";
import { ArraySessionData } from "@deepseek-ai/dsh-session-data";
import { Session } from "@deepseek-ai/dsh-session-store";
import { sessionDataBindingOf } from "@morlay/dsh-session";
import { SessionData, SessionProjections } from "@morlay/dsh-session/contract";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";

describe("`sessionStats` 投影", { timeout: 20_000 }, () => {
  test("装配后会话里就有这个键，初值是全零的计数与时长", async () => {
    const root = await mkdtemp(join(tmpdir(), "dsh-session-stats-"));
    onTestFinished(() => rm(root, { recursive: true, force: true }));
    const app = await bootstrapApplication({
      providers: [
        ...provideSession(),
        ...provideSessionProjection(),
        { provide: AppEnv, useValue: createTestingAppEnv({ root: root }) },
      ],
      timeoutMs: 20_000,
    });
    onTestFinished(() => app.dispose().catch(() => {}));

    // 造一条**不挂 store** 的会话（`fromData` 走的是 `prepare` 内部同一条路）：投影快照只需要一个 Session。
    const header = buildSessionHeader(SessionId("stats-demo"));
    const log = checkSessionLog(header.id, header, [], SessionLogOffset(0), "detached");
    // 数据绑装配里那一份 `sessionData`：投影折叠读的正是它的 State Map。
    const session = Session.fromData(
      new ArraySessionData(log, sessionDataBindingOf(app.get(SessionData))),
      { mode: "create" },
    );

    const values = (
      app.get(SessionProjections).snapshot(session) as {
        values?: Record<string, unknown>;
      }
    ).values;
    expect(Object.keys(values ?? {})).toContain("sessionStats");
    // 形状给到渲染面读的那几项：两枚 pill 分别看 `steps` 与 token 计数。
    expect(values?.["sessionStats"]).toMatchObject({
      turns: 0,
      steps: 0,
      llmMs: 0,
      toolMs: 0,
      ttftMs: 0,
      decodeMs: 0,
      decodeTokens: 0,
    });
  });
});
