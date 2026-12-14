// tool-output 域的局部闭环：真 `LocalSpillStore` + 真 `Tools` / `TokenMeter`（落盘根用上游默认：
// 进程私有的临时目录，本用例不额外指定）。
//
// 断言落在这一组唯一有返回值的行为上：`saveText` 真的把正文落成文件，并给出字节数与定位串。
// 其余两行（落盘策略、结果裁剪）没有自己的契约面，装得上、依赖满足即为它们的判据。
import { SpillLocal } from "@morlay/dsh-agent-loop";
import { SystemPromptDefault, ToolRegistryDefault } from "@morlay/dsh-agent";
import {
  buildSessionHeader,
  checkSessionLog,
  SessionId,
  SessionLogOffset,
} from "@deepseek-ai/dsh-session";
import { ArraySessionData } from "@deepseek-ai/dsh-session-data";
import { Session } from "@deepseek-ai/dsh-session-store";
import { sessionDataBindingOf } from "@morlay/dsh-session";
import { SessionData, Sessions } from "@morlay/dsh-session/contract";
import {
  provideSession,
  provideSessionProjection,
  provideTokenMeter,
} from "@morlay/dsh-session/server";
import { provideToolOutput } from "../tool-output.provide.ts";
import { bootstrapApplication, type App } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";

/**
 * 造一条已入账的会话（上游 0.2.3 把「造 + 进账」拆成数据面三步之后的等价写法）。
 * @param app - 装配面（目录面与数据面都从它取）。
 * @param id - 会话 id。
 * @returns 已入账的会话。
 */
function createSession(app: App, id: SessionId): Session {
  const header = buildSessionHeader(id);
  const log = checkSessionLog(header.id, header, [], SessionLogOffset(0), "detached");
  // 数据绑装配里那一份 `sessionData`（上游 0.2.3-alpha.4 起数据的第二参）：投影折叠读它的 State Map。
  const session = Session.fromData(
    new ArraySessionData(log, sessionDataBindingOf(app.get(SessionData))),
    { mode: "create" },
  );
  const sessions = app.get(Sessions);
  sessions.enter(session);
  sessions.announce(session);
  return session;
}

async function boot(): Promise<App> {
  const app = await bootstrapApplication({
    providers: [
      // 数据面与会话存储同一份清单（`SessionDataDefault`），且必须排在投影注册表之前：
      // 上游 `SessionProjectionRegistry` 的 `inject` 里就有 `sessionData`（`fromCordis` 按装配期的 store 判）。
      ...provideSession(),
      ...provideSessionProjection(),
      ...provideTokenMeter(),

      SystemPromptDefault,
      ToolRegistryDefault,
      ...provideToolOutput(),
    ],
    timeoutMs: 20_000,
  });
  return app;
}

describe("tool-output 域", () => {
  test("落盘行把正文写成文件，并给出字节数与定位串", { timeout: 20_000 }, async () => {
    const app = await boot();
    try {
      // 令牌是**行**（`SpillLocal`）：上游类只是它包装的实现，不再是令牌。
      const spill = app.get(SpillLocal);

      // 会话身份由真存储铸出来（本包不依赖 `@deepseek-ai/dsh-session` 的品牌工厂）。
      // 上游 0.2.3 把「造会话」拆成数据面三步：`SessionData` → `Session.fromData` → `enter` / `announce`。
      const session = createSession(app, SessionId("tool-output-demo"));
      const ref = await spill.saveText({
        owner: { sessionId: session.id },
        source: { kind: "session-reference", sessionId: session.id, label: "result" },
        suggestedName: "demo.txt",
        content: "长输出的正文",
      });

      expect(ref.bytes).toBe(new TextEncoder().encode("长输出的正文").byteLength);
      expect(ref.locator).toContain("demo");
      expect(ref.retrievalHint.length).toBeGreaterThan(0);
    } finally {
      // 收尾放在测试体里而不是 `onTestFinished`：`dispose` 要等上游 spill / registry 的在途写盘收尾，
      // 并行构建机上会超过 vitest 默认的 10s `hookTimeout`（钩子超时没有 per-call 的 timeout 可给，
      // `onTestFinished` 也不支持）。放进测试体后按本用例的 `testTimeout`（上面 20s）计，
      // 且断言失败时 `finally` 照样释放装配。
      await app.dispose();
    }
  });
});
