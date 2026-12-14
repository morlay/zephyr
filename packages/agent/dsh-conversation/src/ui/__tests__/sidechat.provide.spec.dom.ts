// 判据：`/side` 这一行装出来的是**四件注册**（命令 / 右栏 tab 类型 / tab 座位 / 子会话资源），且能干净卸载。
//
// 咬的是什么：sidechat 把四件事分散在四个注册表里，任一处接错都不报错 —— 表现是「`/side` 敲下去没反应」
// 或「右栏开了个空页签」。所以这里判注册面；fork 本身是宿主端点的事，不在本判据里。
//
// 两个替身：`commandUi`（真行要 `remote.commands`，那是命令域的判据）与 `sessions`（真行要传输端）。
// 右栏行与 tab 注册表用真的：`sidebar.right.pane.tab` 这一族槽位由右栏行**声明**，seat 走 `slots.inject`，
// 槽位没声明就不会触发 —— 替身右栏会让座位判据永远为 0（那不是本行的错，是夹具的错）。
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { propertyOf, RemoteClient } from "@morlay/zephyr-app/contract";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import {
  ConfigFormsInMemory,
  installMemoryStorage,
  provideClientChain,
  provideLayout,
  provideSidebarRight,
  provideTheme,
  SidebarRightDefault,
  SidebarRightTabs,
  Slots,
} from "@morlay/zephyr-app/ui";
import { CommandUiClient } from "@morlay/dsh-command/contract";
import {
  ConversationClient,
  SessionController,
  UiWorkspaceClient,
} from "@morlay/dsh-conversation/contract";
import { WorkspacesClient } from "@morlay/dsh-workspace/contract";
import { UiConversation } from "../conversation/conversation.token.ts";
import { SessionEndpointClient } from "@morlay/dsh-session/ui";
import { RightbarSeats } from "../shell/rightbar-seats.ts";
import { provideSidechatUi } from "../sidechat.provide.ts";

/**
 * 装一次这一行。
 * @returns 装好的应用与命令表上收到的贡献（卸载由每条用例自己收口）。
 */
async function mount() {
  onTestFinished(installMemoryStorage());
  const commands: { name: string; ui?: { kind: string } }[] = [];
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      ...provideClientChain(),
      ...provideTheme(),
      ...provideLayout(),
      // 右栏行 + 座位行：`sidebar.right.pane.tab` 这一族槽位由它们声明（seat 走 `slots.inject`，
      // 槽位没声明就不会触发）。替身右栏会让座位判据永远为 0 —— 那是夹具的错，不是本行的错。
      ...provideSidebarRight(configure(SidebarRightDefault, { onScreenScope: "session" })),
      RightbarSeats,
      {
        provide: CommandUiClient,
        useValue: {
          register(contribution: { name: string; ui?: { kind: string } }) {
            commands.push(contribution);
            return () => {};
          },
          decorate: () => () => {},
          dismiss: () => {},
        },
      },
      {
        provide: SessionController,
        useValue: { list: { getSnapshot: () => ({ byId: {} }) }, fork: async () => ({}) },
      },
      // 0.3.0 起上游这一行还要工作区列表面、工作区界面面与输入区面（归档判断、打开父会话、搬草稿）：
      // 本 spec 判的是注册面，三处都只给装配期够用的替身，回调本身不在这里跑。
      {
        provide: WorkspacesClient,
        useValue: {
          list: { getSnapshot: () => ({ archivedSessionIds: [] }), subscribe: () => () => {} },
        },
      },
      {
        provide: UiWorkspaceClient,
        useValue: { openSession: () => {}, unarchiveSession: async () => {} },
      },
      // 控制器的形状要**真**：本行装配时按名字取它，判据见 `conversationControllerOf`（契约成员之外还读
      // `fileUploads` 与 `createDrafts`——缺了它们下游拿到的是 `undefined` 当 observable 源用）。
      {
        provide: ConversationClient,
        useValue: {
          input: { for: () => ({}) },
          blocks: {},
          send: async () => {},
          updateQueue: async () => {},
          cancel: async () => {},
          loadOlder: async () => {},
          fileUploads: { getSnapshot: () => ({}), subscribe: () => () => {} },
          createDrafts: () => [],
        },
      },
      // 子会话资源打开时才用（本 spec 不解地址）：只要 `binding()` 给得出折叠开关就够。
      {
        provide: UiConversation,
        useValue: { binding: () => ({ setInheritedHistoryFolded: () => {} }) },
      },
      // 上游这一行 `ctx.inject(['remote.sidechat', 'remote.session', …])`：`remote.session` 由会话组的客户端形态
      // 挂载（它只声明 descriptor，本 spec 不发请求），缺了它这一行会一直待激活、四件注册一件都不跑。
      SessionEndpointClient,
      ...provideSidechatUi(),
    ],
    timeoutMs: 60_000,
  });
  return { app, commands };
}

describe("旁支会话（/side）的浏览器半", { timeout: 60_000 }, () => {
  test("四件注册都落到各自的表里：命令、tab 类型、tab 座位、子会话资源", async () => {
    const { app, commands } = await mount();
    try {
      expect(
        commands.map((command) => command.name),
        "/side 没进命令表：输入框里敲不出来",
      ).toContain("side");
      expect(
        commands.find((command) => command.name === "side")?.ui?.kind,
        "/side 不是 action 型：选了它也不会去 fork",
      ).toBe("action");
      const tabs = app.get(SidebarRightTabs).entries();
      const sidechat = tabs.find((tab) => tab.kind === "sidechat");
      expect(sidechat, "右栏没有 sidechat 类型：子会话开不进右栏").toBeDefined();
      expect(
        sidechat?.canOpen?.("dsh-resource://sidechat/session/child-1"),
        "sidechat 类型不认自己的地址",
      ).toBe(true);
      expect(
        sidechat?.canOpen?.("dsh-resource://file/session/x/a.md"),
        "sidechat 抢了别人的地址",
      ).toBe(false);
      // 座位：正文与标题两条注册进右栏 tab 槽位（正文里再挂 `sidechat.conversation` 子槽）。
      const slots = app.get(Slots);
      expect(
        slots.entries("sidebar.right.pane.tab").length,
        "右栏 tab 座位没注册：页签能开出来但是空的",
      ).toBeGreaterThan(0);
      expect(
        slots.entries("sidebar.right.pane.tab.title").length,
        "页签标题座位没注册",
      ).toBeGreaterThan(0);
    } finally {
      await app.dispose();
    }
  });

  // 真机上那条报错（`this.ctx.remote.sidechat.fork is not a function`）的接缝就在这里：
  // `/side` 调到的是 `remote.sidechat` 上的方法面，而它由这一行的 `$mount` 登记 —— 注册面全绿也说明不了它存在。
  test("remote.sidechat 的方法面两个都在", async () => {
    const { app } = await mount();
    try {
      const remote: unknown = app.get(RemoteClient);
      const face: unknown = propertyOf(remote, "sidechat");
      expect(face, "remote.sidechat 整个名字都没登记（$mount 没挂上）").toBeDefined();
      expect(
        typeof propertyOf(face, "fork"),
        "remote.sidechat.fork 不是函数：/side 敲下去就是 TypeError",
      ).toBe("function");
      expect(
        typeof propertyOf(face, "archiveUnused"),
        "remote.sidechat.archiveUnused 不是函数",
      ).toBe("function");
    } finally {
      await app.dispose();
    }
  });

  // 装第二次能成，就是第一次真的撤销干净了（tab 类型 id 撞车会在第二次装配时抛）。
  test("装卸两轮：第二次装配仍成功", async () => {
    const first = await mount();
    const kinds = first.app
      .get(SidebarRightTabs)
      .entries()
      .map((tab) => tab.kind);
    expect(kinds, "第一次就没装出 sidechat").toContain("sidechat");
    await first.app.dispose();
    const second = await mount();
    try {
      expect(
        second.app
          .get(SidebarRightTabs)
          .entries()
          .map((tab) => tab.kind),
        "第二次装不出 sidechat：第一次的 tab 类型没注销",
      ).toContain("sidechat");
    } finally {
      await second.app.dispose();
    }
  });
});
