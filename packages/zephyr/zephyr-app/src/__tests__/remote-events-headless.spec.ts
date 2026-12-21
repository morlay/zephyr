// headless 装配不挂 `RemoteEventsSource`：没有浏览器客户端时，`user-questions/request` 这类要答复的 waterfall
// 必须走上游的 `noAnswerer`（立刻以「没有应答者」拒绝），而不是把请求挂在 gateway 里等一个永不会连上的客户端。
//
// 两条对照：剔掉转发事件源 → 立刻被兜底拒；保留它而确实没有客户端 → 请求停在 pending（所以要剔）。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished, vi } from "vitest";
import { without, type Context } from "@morlay/zephyr";
import { scopeTarget } from "@deepseek-ai/dsh-scope/src/index.ts";
import {
  provideApiGateway,
  provideFrameworkHost,
  RemoteEventsSource,
  RemoteQuestions,
} from "@morlay/zephyr-app";
import { TypertGateway } from "@morlay/zephyr-app/contract";
import { mountWireApp } from "./support/wire-app.ts";

/** 一条要答复的请求（本 spec 只用到这一样）。 */
const QUESTION = { questions: [{ id: "q1", question: "继续吗？" }] };

/** 上游 `UserQuestionService.dispatch` 的兜底：没有应答者接手时立刻拒绝。 */
function noAnswerer(): Promise<never> {
  return Promise.reject(new Error("no user-questions answerer accepted the request"));
}

/** 把一条 `user-questions/request` 按上游的调用形状派发出去（带 scope carrier 与 `agent`）。 */
function askOn(app: { readonly ctx: Pick<Context, "waterfall"> }): Promise<unknown> {
  const agent = { id: "a1", ctx: app.ctx };
  return Promise.resolve(
    app.ctx.waterfall(
      scopeTarget(agent, agent),
      "user-questions/request",
      { ...QUESTION, agent },
      noAnswerer,
    ),
  );
}

describe("headless 装配不挂转发事件源", { timeout: 20_000 }, () => {
  test("RemoteEventsSource 可被 without 剔掉：细粒度入口与框架宿主入口都一样", () => {
    expect(provideApiGateway()).toContain(RemoteEventsSource);
    expect(provideFrameworkHost()).toContain(RemoteEventsSource);
    expect(provideApiGateway(without(RemoteEventsSource))).not.toContain(RemoteEventsSource);
    expect(provideFrameworkHost(without(RemoteEventsSource))).not.toContain(RemoteEventsSource);
  });

  test("剔掉之后：请求立刻走上游 noAnswerer，不挂在 gateway 里", async () => {
    const host = await mountWireApp({ remoteEvents: false });
    onTestFinished(() => host.dispose());
    expect(host.app.tryGet(RemoteQuestions), "清单里没有转发事件源这一行").toBeUndefined();

    const startedAt = Date.now();
    await expect(askOn(host.app)).rejects.toThrow(
      /no user-questions answerer accepted the request/u,
    );
    expect(Date.now() - startedAt, "立刻失败，不是等到超时").toBeLessThan(2_000);
    expect(
      host.app.get(TypertGateway).getPendingRemoteEvents(),
      "没有 pending 的事件挂在那里",
    ).toEqual([]);
  });

  test("保留它而没有客户端：请求停在 pending——headless 不该挂它的原因", async () => {
    const host = await mountWireApp();
    onTestFinished(() => host.dispose());
    const gateway = host.app.get(TypertGateway);
    const pending = askOn(host.app);
    // 卸载时事件源被移除会以错收尾：这里只关心它在此之前不会自己结束。
    pending.catch(() => {});
    await vi.waitFor(() => expect(gateway.getPendingRemoteEvents().length).toBe(1), {
      timeout: 5_000,
    });
    let settled = false;
    const mark = (): boolean => {
      settled = true;
      return true;
    };
    void pending.then(mark, mark);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(settled, "没有客户端：请求不会自己结束").toBe(false);
    await host.dispose();
  });
});
