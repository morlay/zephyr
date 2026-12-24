// 判据：**真机宿主半清单装得起来**（`customProvidersOf()` 被 boot 过）。
//
// 与浏览器半那条（`client/__tests__/client-boot.spec.dom.ts`）是同一件事的两半，理由也同：
// 装配层的清单判据里只有「清单不撞名」（只算名字、不 boot），于是**装配序**缺陷在测试里全绿、上真机即崩
// （task-25：依赖令牌没归一 → 消费者排到提供者之前 → `sidebarRightTabs 未初始化`）。
//
// 判的是什么、不判什么：
// - **判**：清单能装配、每一行的 `onInit` 都跑完（`rows` 全 `started`）、web 真的 listen 过、
//   卸载后端口真的关掉、能再装一次；
// - **不判**：端点行为（归各域 `__tests__`）、agent 真跑一轮（归能力层）、发布线（归 `apps/dsh`）。
//
// **它能带真端口进门禁**的三条门槛与证据记在 `apps/.agents/designs/20261113-整装测试的判据分层.md` 与
// `apps/.agents/standards/HOW_TO_VERIFY.md`；
// 本用例自己给的是部署值（端口 `0` + 三项路径各一个本次 tmpdir）；包内读的部署值也只经它们来，
// 所以这条用例不依赖机器上的 `~/.dsh`。
import { connect } from "node:net";
import { mkdtemp, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { bootstrapApplication, Debugger as DebuggerToken, type App } from "@morlay/zephyr";
import { configureWebStartup, WebServer } from "@morlay/zephyr-app/testing";
import { ToolRegistrations } from "@morlay/dsh-agent/contract";
import { SettingSchema } from "@morlay/zephyr-app";
import { McpManager } from "@morlay/dsh-agent/contract";
import { ModelController } from "@morlay/dsh-setting/contract";
import { customProvidersOf } from "../zephyr.provide.ts";

/**
 * 端口上还有人在听吗：连一次，看是不是被立刻拒掉。
 * @param port - 端口。
 * @returns 连上了就是 `true`。
 */
async function acceptsConnection(port: number): Promise<boolean> {
  return await new Promise<boolean>((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const settle = (open: boolean): void => {
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => settle(true));
    socket.once("error", () => settle(false));
  });
}

/**
 * 装一次真机宿主半清单：独立临时数据根 + 系统分配端口，跑完所有 `onInit`，卸载后删目录。
 * @param label - 第几次（诊断用）。
 * @returns 装配后的行数、失败行、端口与模型可见的工具名。
 */
async function bootOnce(label: string): Promise<{
  readonly rows: number;
  readonly failed: string[];
  readonly port: number;
  readonly tools: readonly string[];
  readonly namespaces: readonly string[];
  readonly mcpServers: readonly string[];
  readonly auxiliarySlots: readonly string[];
}> {
  // macOS 上 `/var` 指向 `/private/var`：不归一的话断言路径会对不上（夹具同样处理）。
  const root = await realpath(await mkdtemp(join(tmpdir(), "zephyr-host-boot-")));
  // 三项路径是**部署值**（本层给），三件不同的事：装配根、数据根、起始目录。
  const base = configureWebStartup({ port: 0 }).apply(
    customProvidersOf({
      dataDir: join(root, "data"),
      profileDir: root,
      defaultWorkingDirectory: root,
    }),
  );
  let app: App | undefined;
  try {
    app = await bootstrapApplication({ providers: base, timeoutMs: 180_000 });
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw new Error(
      `${label} 次装配失败：${error instanceof Error ? error.message : String(error)}`,
      {
        cause: error,
      },
    );
  }
  const snapshot = app.get(DebuggerToken).diagnostics();
  const failed = snapshot.rows
    .filter((row) => row.state === "failed")
    .map((row) => `${row.name}：${row.reason ?? "(无原因)"}`);
  // `provideWeb()` 真的 listen 过：端口是系统分配的那个（不是缺省 3080，否则并行 spec 会互抢）。
  const server = app.tryGet(WebServer);
  const port = server?.port ?? 0;
  expect(await acceptsConnection(port), `${label} 次装配后端口必须真的在听`).toBe(true);
  // 模型能看到的工具就是这些名字：它是**装配结果**，所以正反两条判据都从它身上读。
  // 读**注册项**而不是 `ToolRegistry.getAll()`：后者要先选出一个根注册表（本装配是 PTC 根，那条会抛
  // "The selected tool registry is unavailable"）；注册项读口就是为「列出这一作用域注册了哪些工具」开的。
  const tools = app
    .get(ToolRegistrations)
    .getAll()
    .map((tool) => tool.name);
  // 设置页各卡片按宿主 serve 的设置命名空间出现（`whileServed`）：读注册表就是读装配结果。
  const namespaces = app.get(SettingSchema).names();
  // MCP 连接器列表（设置页「连接器」组）：管理器里的服务器名（含装配行注册的两条）。
  const mcpServers = app
    .get(McpManager)
    .list()
    .map((view) => view.name);
  // 模型目录里的辅助任务槽（设置页「会话标题」卡片按它的 `auxiliarySlots` 注册）。
  const auxiliarySlots = ((await app.get(ModelController).catalog()).auxiliarySlots ?? []).map(
    (slot) => slot.id,
  );
  await app.dispose();
  // **卸载后端口必须关掉**：不关的话下一次装配会顶着上一次的 listener 跑，症状是「改了没生效」。
  expect(await acceptsConnection(port), `${label} 次卸载后端口必须关掉`).toBe(false);
  const left = await readdir(root);
  await rm(root, { recursive: true, force: true });
  // 卸载之后目录里该只剩我们给的那一项（`data`）：多出来的都是「没登记到卸载链上」的写入。
  expect(left, `卸载后残留：${left.join(", ")}`).toEqual(["data"]);
  return {
    rows: snapshot.rows.length,
    failed,
    port,
    tools,
    namespaces,
    mcpServers,
    auxiliarySlots,
  };
}

describe("真机宿主半清单（customProvidersOf）", () => {
  test("装得起来：所有行 onInit 跑完、web 真的 listen 过、卸载干净", async () => {
    const first = await bootOnce("第 1");
    expect(first.failed, `装配失败的行：\n${first.failed.join("\n")}`).toEqual([]);
    expect(first.rows).toBeGreaterThan(100);
  }, 300_000);

  test("装第二次也成功：第一次 dispose 真的撤销了它注册的一切", async () => {
    const second = await bootOnce("第 2");
    expect(second.failed, `装配失败的行：\n${second.failed.join("\n")}`).toEqual([]);
  }, 300_000);

  // 上游实验包 timeline（`todo_write` 的替代品）**随本部署装配**：任务树 / 进度条 / 定时报告都在。
  // 判据钉住两件事：①`timeline_*` 工具真的注册上（宿主半的行在跑）；②装配仍绿（它注入的六个面都到位）。
  // 谁把它从清单里撤掉，这条就红。
  test("timeline 随本部署装配：timeline_* 工具在，装配仍绿", async () => {
    const booted = await bootOnce("有 timeline");
    expect(booted.failed, `装配失败的行：\n${booted.failed.join("\n")}`).toEqual([]);
    expect(booted.tools.filter((name) => name.startsWith("timeline_")).length).toBeGreaterThan(0);
    expect(booted.rows).toBeGreaterThan(100);
  }, 300_000);

  // 上游实验包 terminal（持久终端）**随本部署装配**：注册表 / 侧栏终端后端 + 用户终端工具 / 六个 PTY 工具三条行都在。
  // 判据钉住两件事：①PTY 工具行的 `terminal_open` 与面板行的 `user_terminal_list` 真的注册上（两条行都在跑）；
  // ②装配仍绿（它们按名字注入的 terminals / terminalController / sandboxPolicy / tools / systemPrompt /
  // workingDirectory 六个面都到位）。谁把它从清单里撤掉，这条就红。
  test("terminal 随本部署装配：terminal_open 与 user_terminal_list 在，装配仍绿", async () => {
    const booted = await bootOnce("有 terminal");
    expect(booted.failed, `装配失败的行：\n${booted.failed.join("\n")}`).toEqual([]);
    expect(booted.tools).toEqual(expect.arrayContaining(["terminal_open", "user_terminal_list"]));
    expect(booted.rows).toBeGreaterThan(100);
  }, 300_000);

  // 设置页「内置」组各卡片要的宿主设置命名空间随本部署装配（卡片按 `configForms.whileServed` 注册，
  // 少了任何一个命名空间那张卡片就不出现）：web（网页搜索与获取）、agent-loop、bash-sandbox（终端）、
  // subagent 与 subagent-model-selection-settings（子智能体）。
  test("设置页内置卡片要的命名空间已注册：web / agent-loop / bash-sandbox / subagent / mcp", async () => {
    const booted = await bootOnce("设置命名空间");
    expect(booted.failed, `装配失败的行：\n${booted.failed.join("\n")}`).toEqual([]);
    expect(booted.namespaces).toEqual(
      expect.arrayContaining([
        "web",
        "agent-loop",
        "bash-sandbox",
        "subagent",
        "subagent-model-selection-settings",
        "auxiliary-model",
        "auxiliary-model-session-title",
        "mcp",
      ]),
    );
  }, 300_000);

  // 模型目录里有 `session-title` 辅助槽（设置页「会话标题」卡片按它的 `auxiliarySlots` 注册）。
  test("辅助模型：模型目录的 auxiliarySlots 含 session-title", async () => {
    const booted = await bootOnce("辅助模型");
    expect(booted.failed, `装配失败的行：\n${booted.failed.join("\n")}`).toEqual([]);
    expect(booted.auxiliarySlots).toContain("session-title");
  }, 300_000);

  // 设置页「连接器」组的两个入口：agent-use 的两条 MCP 服务器行注册进管理器。
  test("连接器列表里有 agent_browser 与 agent_desktop 两个入口", async () => {
    const booted = await bootOnce("MCP 连接器");
    expect(booted.failed, `装配失败的行：\n${booted.failed.join("\n")}`).toEqual([]);
    expect(booted.mcpServers).toEqual(expect.arrayContaining(["agent_browser", "agent_desktop"]));
  }, 300_000);
});
