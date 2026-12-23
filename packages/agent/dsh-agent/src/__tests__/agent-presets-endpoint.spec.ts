// `agentPresets` 组的**宿主面**：`AgentPresetsEndpointRow` 继承 `endpoint/` 的契约类，把五个 wire 方法转发到
// 本部署的 roster（`AgentPresetsStub`，它 `extends AgentPresets`，所以契约令牌上就是它）。
//
// 判据四条：
// - **转发**：`composed` / `label` / `list` / `read` / `select` 都落到 roster 上（返回值原样透传，不包 `RemoteResult`）；
// - **令牌真的是同一个**：清单里只放 `AgentPresetsStub`，行的 `inject.optional(AgentPresets)` 就拿到了它
//   （本行因此不需要按名字兜底就能工作）；
// - **不再是 404**：`agentPresets/*` 在 `RemoteHandlers` 上有 handler；
// - **没有 roster 时不许静默**：清单里没有那一行时，第一次调用必须抛一条点名该由谁提供的错误。
import { bootstrapApplication } from "@morlay/zephyr";
import {
  provideApiGateway,
  provideRemoteGroups,
  provideTypert,
  RemoteHandlers,
} from "@morlay/zephyr-app";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { Agents } from "../contract/index.ts";
import { AgentPresetsStub } from "../agent-presets.stub.ts";
import { AgentPresetsEndpointRow } from "../server/agent-presets.endpoint.ts";

/** 会话注册表的替身：按会话 id 取一个 agent 身份（`label` 要读会话 header 里记的那份 preset）。 */
class AgentsStub {
  /**
   * 按会话 id 取活着的 agent（替身：任何 id 都给同一个身份）。
   * @returns agent 身份。
   */
  get(): { readonly id: string; readonly session: { readonly header: Record<string, never> } } {
    // 会话 header 空：`presetForSession` 因此走部署默认那一份（`ptc`）。
    return { id: "agent-1", session: { header: {} } };
  }
}

/**
 * 起最小宿主装配：roster 行 + 宿主端点行 + 组装载入口（`RemoteHandlers` 从 `provideApiGateway()` 来）。
 * @param withRoster - 清单里放不放 roster（`AgentPresetsStub`）；`false` 是「roster 没装」的形态。
 * @returns 装配好的 app 面。
 */
async function boot(
  withRoster = true,
): Promise<{ handlers: RemoteHandlers; row: AgentPresetsEndpointRow }> {
  const app = await bootstrapApplication({
    providers: [
      ...provideTypert(),
      ...provideApiGateway(),
      ...(withRoster ? [AgentPresetsStub, { provide: Agents, useValue: new AgentsStub() }] : []),
      AgentPresetsEndpointRow,
      ...provideRemoteGroups(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return { handlers: app.get(RemoteHandlers), row: app.get(AgentPresetsEndpointRow) };
}

describe("agentPresets 的宿主面", { timeout: 30_000 }, () => {
  test("`list` 转发到 roster：一条 preset，且标成默认（令牌是同一个，不需要按名字兜底）", async () => {
    const { row } = await boot();
    expect(await row.list(), "返回值要原样透传（不包 RemoteResult）").toEqual({
      presets: [{ id: "ptc", name: "PTC", description: "本部署固定的一份行清单", isDefault: true }],
    });
  });

  // 上游 `remoteComposedPreset(agent)` 就是 `composedPreset(agent.ctx) ?? null`：本行把 wire 的 `agentId`
  // 换成 agent 身份再落到 roster 上（`null` 与 `undefined` 的区别在 wire 上是有意义的）。
  test("`composed` 转发到 roster：wire 的 `agentId` 换成 agent 身份，组成 id 原样回来", async () => {
    const { row, handlers } = await boot();
    expect(await row.composed(SessionId("session-1")), "row 直调").toBe("ptc");
    expect(
      await handlers.invoke("agentPresets/composed", { agentId: "session-1" }),
      "wire 那一条不再是 404",
    ).toBe("ptc");
  });

  test("`composed` 遇到没有活着的 agent：本行先拦下来并说明要什么", async () => {
    const app = await bootstrapApplication({
      providers: [
        ...provideTypert(),
        ...provideApiGateway(),
        AgentPresetsStub,
        { provide: Agents, useValue: { get: () => undefined } },
        AgentPresetsEndpointRow,
        ...provideRemoteGroups(),
      ],
      timeoutMs: 20_000,
    });
    onTestFinished(() => app.dispose().catch(() => {}));
    const row = app.get(AgentPresetsEndpointRow);
    await expect(row.composed(SessionId("session-1"))).rejects.toThrow(/没有活着的 agent/u);
  });

  test("wire 上 `agentPresets/list` 有 handler：不再是 404，且落到 roster 上", async () => {
    const { handlers } = await boot();
    const result = await handlers.invoke("agentPresets/list", {});
    expect(result, `list 的返回值：${JSON.stringify(result)}`).toEqual({
      presets: [{ id: "ptc", name: "PTC", description: "本部署固定的一份行清单", isDefault: true }],
    });
  });

  // 上游 `remoteLabel(agent)` 按会话记录的 preset id 读那份发布的 name / description（读不到答 `null`）：
  // 本行把 wire 的 `agentId` 换成 agent 身份再落到 roster 上。
  test("`label` 转发到 roster：wire 的 `agentId` 换成 agent 身份，展示元数据原样回来", async () => {
    const { row, handlers } = await boot();
    expect(await row.label(SessionId("session-1")), "row 直调").toEqual({
      id: "ptc",
      name: "PTC",
      description: "本部署固定的一份行清单",
    });
    expect(
      await handlers.invoke("agentPresets/label", { agentId: "session-1" }),
      "wire 那一条不再是 404",
    ).toEqual({ id: "ptc", name: "PTC", description: "本部署固定的一份行清单" });
  });

  // 本部署的 preset 是固定行清单，没有 declarative 组成：`read` 要抛可读错误（由 roster 那一行抛），
  // 不是 404、也不是编一份假的 YAML 回去。
  test("`read` 转发到 roster：本部署没有组成文档，抛点名原因的错误", async () => {
    const { row } = await boot();
    await expect(row.read("ptc")).rejects.toThrow(/没有 entry-list 组成文档/u);
    await expect(row.read("ptc")).rejects.toThrow(/dsh-agent-preset-registry/u);
    await expect(row.read("unknown")).rejects.toThrow(/未知的 agent preset/u);
  });

  test("`select` 转发到 roster：本部署不支持切换，错误来自 roster 而不是本行", async () => {
    const { row } = await boot();
    await expect(row.select(SessionId("session-1"), "standard")).rejects.toThrow(
      /本部署不支持切换 agent preset（请求的是 standard）/u,
    );
  });

  test("`select` 遇到没有活着的 agent：本行先拦下来并说明要什么", async () => {
    const app = await bootstrapApplication({
      providers: [
        ...provideTypert(),
        ...provideApiGateway(),
        AgentPresetsStub,
        { provide: Agents, useValue: { get: () => undefined } },
        AgentPresetsEndpointRow,
        ...provideRemoteGroups(),
      ],
      timeoutMs: 20_000,
    });
    onTestFinished(() => app.dispose().catch(() => {}));
    const row = app.get(AgentPresetsEndpointRow);
    await expect(row.select(SessionId("session-1"), "standard")).rejects.toThrow(
      /没有活着的 agent/u,
    );
  });

  test("`label` 遇到没有活着的 agent：本行先拦下来并说明要什么", async () => {
    const app = await bootstrapApplication({
      providers: [
        ...provideTypert(),
        ...provideApiGateway(),
        AgentPresetsStub,
        { provide: Agents, useValue: { get: () => undefined } },
        AgentPresetsEndpointRow,
        ...provideRemoteGroups(),
      ],
      timeoutMs: 20_000,
    });
    onTestFinished(() => app.dispose().catch(() => {}));
    const row = app.get(AgentPresetsEndpointRow);
    await expect(row.label(SessionId("session-1"))).rejects.toThrow(/没有活着的 agent/u);
  });

  // roster 那一行不在清单里：装配期不报（一个组的 404 不该让整个应用起不来），第一次调用报。
  test("清单里没有 roster：第一次调用就抛，文案点名该由谁提供", async () => {
    const { row } = await boot(false);
    await expect(row.list()).rejects.toThrow(/agentPresets：本仓没有发布 agent preset roster/u);
    await expect(row.list()).rejects.toThrow(/provideAgent\(\)/u);
  });
});
