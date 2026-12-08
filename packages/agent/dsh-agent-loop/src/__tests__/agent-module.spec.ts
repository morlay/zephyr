/**
 * 装配冒烟：`provideAgent` 的一组 provider 能起来，端口也能取到。
 *
 * 只做「装配成功 + 令牌可用」这一层；跑循环的用例在 `agent-loop.spec.ts`。
 */
import { RemoteHandlersDefault } from "@morlay/zephyr-app";
import { bootstrapApplication } from "@morlay/zephyr";
import { AppEnv } from "@morlay/zephyr-app";
import { provideSession, provideSessionProjection } from "@morlay/dsh-session/server";
import { describe, expect, test } from "@morlay/zephyr-app/testing";
import { Llm, SystemPrompt } from "@morlay/dsh-agent/contract";
import { Agents, Tools } from "@morlay/dsh-agent/contract";
import { provideAgent } from "@morlay/dsh-agent";

describe("provideAgent", () => {
  test(
    "装配后 Agents / Llm / Tools / SystemPrompt 都能解析（headless 层）",
    { timeout: 20_000 },
    async ({ appEnv }) => {
      const app = await bootstrapApplication({
        providers: [
          ...provideSession(),
          ...provideSessionProjection(),
          { provide: AppEnv, useValue: appEnv },
          RemoteHandlersDefault,
          ...provideAgent(),
        ],
      });
      try {
        expect(app.get(Agents)).toBeDefined();
        expect(app.get(Llm)).toBeDefined();
        expect(app.get(Tools)).toBeDefined();
        expect(app.get(SystemPrompt)).toBeDefined();
      } finally {
        await app.dispose();
      }
    },
  );
});
