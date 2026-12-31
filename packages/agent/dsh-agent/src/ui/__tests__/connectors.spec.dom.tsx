// 判据（票 04）：「连接器」分组——条目来自 `remote.mcpManager.watch`（注册型与配置型同一张列表）；
// 配置型（`mcp` 命名空间）可编辑 / 新增 / 删除；注册型只读；表单编辑 `oauth`（clientId / scope）与 token，
// 保存保留表单没编辑的字段。
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { fireEvent, render } from "@testing-library/react";
import { onTestFinished, vi } from "vitest";
import { ConfigForms, LocaleRegistrar } from "@morlay/zephyr-ui/contract";
import { RemoteGroupFaces } from "@morlay/zephyr-app/ui";
import type { McpManagedServerView } from "@deepseek-ai/dsh-mcp-manager/types";
import { CredentialsEndpoint } from "@morlay/dsh-setting/endpoint";
import { ConnectorsExtraGroups, NEW_CONNECTOR } from "../connectors.tsx";

/** 一份服务器视图（启用 = 已连上；停用 = 管理器没起实例）。 */
function viewOf(name: string, enabled = true): McpManagedServerView {
  return {
    name,
    configured: enabled,
    status: enabled ? { state: "connected", toolCount: 0, connectedAt: 0 } : { state: "disabled" },
  };
}

/** 一个能当字典行用的对象（判据用）。 */
function isRow(entry: unknown): entry is Record<string, unknown> {
  return typeof entry === "object" && entry !== null;
}

/** 快照里 `servers` 那一字典（测试写进去的都是对象；别的形状当空）。 */
function serversOf(value: Record<string, unknown>): Record<string, Record<string, unknown>> {
  const servers = value["servers"];
  if (!isRow(servers)) return {};
  const rows: Record<string, Record<string, unknown>> = {};
  for (const [name, entry] of Object.entries(servers)) {
    if (isRow(entry)) rows[name] = entry;
  }
  return rows;
}

/** 可写的内存表单（记录 `set` 的字段与值，并通知订阅者）。 */
function fakeConfigForms(initial: Record<string, unknown>) {
  let value: Record<string, unknown> = initial;
  let snapshot = { status: "ready", writable: true, revision: 1, value };
  const listeners = new Set<() => void>();
  const form = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: async (field: string, next: unknown) => {
      value = { ...value, [field]: next };
      snapshot = { ...snapshot, value, revision: snapshot.revision + 1 };
      for (const listener of listeners) listener();
      return true;
    },
    mutate: async () => true,
    unset: async () => true,
  };
  return {
    service: { get: () => form },
    snapshot: () => snapshot,
    servers: () => serversOf(snapshot.value),
  };
}

/** 一条 `watch` 流：先推一次的视图列表，然后挂起直到 abort。 */
async function* watchOf(views: readonly McpManagedServerView[], signal: AbortSignal) {
  yield [...views];
  await new Promise<void>((resolve) => {
    signal.addEventListener(
      "abort",
      () => {
        resolve();
      },
      { once: true },
    );
  });
}

/** 组面读口替身：`mcpManager` 给 `watch`、`credentials` 给 `set`（并记录写入的凭据）。 */
function fakeFaces(views: readonly McpManagedServerView[], secrets: [string, string][]) {
  const watchFace = { watch: (signal: AbortSignal) => watchOf(views, signal) };
  const credentialsFace = {
    set: async (ref: string, value: string) => {
      secrets.push([ref, value]);
    },
  };
  return {
    faceOf: () => watchFace,
    when: async () => {},
    require: async (group: unknown, narrow?: (candidate: Record<string, unknown>) => unknown) => {
      const face = group === CredentialsEndpoint ? credentialsFace : watchFace;
      return narrow === undefined ? face : narrow(face);
    },
    requireNow: () => watchFace,
  };
}

/** 字典替身：`t(key)` 原样返回键（文案不属于本用例的判据）。 */
const fakeLocale = {
  register: () => () => {},
  bind: () => (key: string) => key,
};

/**
 * 装一次分组提供者。
 * @param views - `watch` 推来的服务器视图。
 * @param servers - `mcp` 命名空间里的 `servers` 字典。
 * @returns 装好的应用、表单替身与凭据写入记录。
 */
async function boot(views: readonly McpManagedServerView[], servers: Record<string, unknown> = {}) {
  const forms = fakeConfigForms({ servers });
  const secrets: [string, string][] = [];
  const app = await bootstrapApplication({
    providers: [
      { provide: ConfigForms, useFactory: () => forms.service },
      { provide: RemoteGroupFaces, useFactory: () => fakeFaces(views, secrets) },
      { provide: LocaleRegistrar, useFactory: () => fakeLocale },
      ConnectorsExtraGroups,
    ],
    timeoutMs: 8_000,
  });
  onTestFinished(async () => {
    await app.dispose();
  });
  await vi.waitFor(() => {
    expect(app.get(ConnectorsExtraGroups).groups()[0]?.entries().length).toBeGreaterThan(0);
  });
  return { app, forms, secrets };
}

/** 一条 stdio 配置（保存后会被重写的字段）。 */
const STDIO = { transport: "stdio", command: "npx", args: ["-y", "pkg"], env: {}, enabled: true };

describe("「连接器」分组", () => {
  test("条目来自 watch 流：注册型与配置型在同一张列表里", async () => {
    const { app } = await boot([viewOf("agent_browser"), viewOf("github", false)]);
    const group = app.get(ConnectorsExtraGroups).groups()[0];
    expect(group?.id).toBe("connectors");
    expect(group?.entries()).toEqual([
      { id: "agent_browser", label: "agent_browser", enabled: true },
      { id: "github", label: "github", enabled: false },
    ]);
  });

  test("配置型服务器：改命令并保存，写回 `servers`（保留表单没编辑的字段）", async () => {
    const { app, forms } = await boot([viewOf("github")], {
      github: { ...STDIO, startupTimeoutMs: 5_000 },
    });
    const group = app.get(ConnectorsExtraGroups).groups()[0];
    const rendered = render(<>{group?.renderDetail("github")}</>);
    const command = rendered.container.querySelector('[data-role="connector-command"]');
    expect(command).not.toBeNull();
    if (command !== null) fireEvent.change(command, { target: { value: "node" } });
    const save = rendered.container.querySelector('[data-action="connector-save"]');
    if (save !== null) fireEvent.click(save);
    await vi.waitFor(() => {
      expect(forms.servers()["github"]).toEqual({
        serverName: "github",
        ...STDIO,
        command: "node",
        startupTimeoutMs: 5_000,
      });
    });
    rendered.unmount();
  });

  test("新增：填名字与命令并保存，`servers` 多一条", async () => {
    const { app, forms } = await boot([viewOf("agent_browser")]);
    const group = app.get(ConnectorsExtraGroups).groups()[0];
    const rendered = render(<>{group?.renderDetail(NEW_CONNECTOR)}</>);
    const name = rendered.container.querySelector('[data-role="connector-name"]');
    const command = rendered.container.querySelector('[data-role="connector-command"]');
    if (name !== null) fireEvent.change(name, { target: { value: "custom" } });
    if (command !== null) fireEvent.change(command, { target: { value: "my-mcp" } });
    const save = rendered.container.querySelector('[data-action="connector-save"]');
    if (save !== null) fireEvent.click(save);
    await vi.waitFor(() => {
      expect(forms.servers()["custom"]).toEqual({
        serverName: "custom",
        transport: "stdio",
        command: "my-mcp",
        args: [],
        env: {},
        enabled: true,
      });
    });
    rendered.unmount();
  });

  test("删除：点删除后 `servers` 里没有这一条", async () => {
    const { app, forms } = await boot([viewOf("github")], { github: STDIO });
    const group = app.get(ConnectorsExtraGroups).groups()[0];
    const rendered = render(<>{group?.renderDetail("github")}</>);
    const remove = rendered.container.querySelector('[data-action="connector-remove"]');
    expect(remove).not.toBeNull();
    if (remove !== null) fireEvent.click(remove);
    await vi.waitFor(() => {
      expect(forms.servers()).toEqual({});
    });
    rendered.unmount();
  });

  test("注册型服务器：不在 `servers` 里，详情只读", async () => {
    const { app } = await boot([viewOf("agent_browser")]);
    const group = app.get(ConnectorsExtraGroups).groups()[0];
    const rendered = render(<>{group?.renderDetail("agent_browser")}</>);
    expect(rendered.container.querySelector('[data-role="connector-readonly"]')).not.toBeNull();
    expect(rendered.container.querySelector('[data-action="connector-save"]')).toBeNull();
    rendered.unmount();
  });

  test("oauth：改 clientId / scope 并保存，`oauth` 其余字段与未编辑字段保留", async () => {
    const { app, forms } = await boot([viewOf("github")], {
      github: {
        transport: "streamable-http",
        url: "https://example.test/mcp",
        headers: {},
        enabled: true,
        startupTimeoutMs: 5_000,
        oauth: { credentialKey: "mcp-client/github", extra: "keep" },
      },
    });
    const group = app.get(ConnectorsExtraGroups).groups()[0];
    const rendered = render(<>{group?.renderDetail("github")}</>);
    const clientId = rendered.container.querySelector('[data-role="connector-client-id"]');
    const scope = rendered.container.querySelector('[data-role="connector-scope"]');
    expect(clientId).not.toBeNull();
    if (clientId !== null) fireEvent.change(clientId, { target: { value: "cid" } });
    if (scope !== null) fireEvent.change(scope, { target: { value: "read write" } });
    const save = rendered.container.querySelector('[data-action="connector-save"]');
    if (save !== null) fireEvent.click(save);
    await vi.waitFor(() => {
      expect(forms.servers()["github"]).toEqual({
        serverName: "github",
        transport: "streamable-http",
        url: "https://example.test/mcp",
        headers: {},
        enabled: true,
        startupTimeoutMs: 5_000,
        oauth: {
          credentialKey: "mcp-client/github",
          extra: "keep",
          clientId: "cid",
          scope: "read write",
        },
      });
    });
    rendered.unmount();
  });

  test("token：输入令牌并保存，写凭据引用并把 `Authorization` 写成模板", async () => {
    const { app, forms, secrets } = await boot([viewOf("my-api")]);
    const group = app.get(ConnectorsExtraGroups).groups()[0];
    const rendered = render(<>{group?.renderDetail(NEW_CONNECTOR)}</>);
    const name = rendered.container.querySelector('[data-role="connector-name"]');
    const transport = rendered.container.querySelector('[data-role="connector-transport"]');
    if (name !== null) fireEvent.change(name, { target: { value: "my-api" } });
    if (transport !== null) fireEvent.change(transport, { target: { value: "streamable-http" } });
    // 切到 streamable-http 之后才有 URL 与认证那几格。
    const url = rendered.container.querySelector('[data-role="connector-url"]');
    const auth = rendered.container.querySelector('[data-role="connector-auth"]');
    expect(url).not.toBeNull();
    expect(auth).not.toBeNull();
    if (url !== null) fireEvent.change(url, { target: { value: "https://example.test/mcp" } });
    if (auth !== null) fireEvent.change(auth, { target: { value: "token" } });
    const token = rendered.container.querySelector('[data-role="connector-token"]');
    expect(token).not.toBeNull();
    if (token !== null) fireEvent.change(token, { target: { value: "s3cret" } });
    const save = rendered.container.querySelector('[data-action="connector-save"]');
    if (save !== null) fireEvent.click(save);
    await vi.waitFor(() => {
      expect(secrets).toEqual([["MCP_MY_API_TOKEN", "s3cret"]]);
      expect(forms.servers()["my-api"]).toEqual({
        serverName: "my-api",
        transport: "streamable-http",
        url: "https://example.test/mcp",
        headers: { Authorization: "Bearer ${credential:MCP_MY_API_TOKEN}" },
        enabled: true,
      });
    });
    rendered.unmount();
  });
});
