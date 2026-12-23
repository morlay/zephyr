// 判据：旁支会话（`/side`）的浏览器半行 ——
// 保留六项贡献（`sidechat` 字典、`/side` 命令、快捷键 `sidechat.new`、`shell.overlay` 的通知与弹窗、
// `conversation.chat.assistant-actions` 的 `sidechat.insert`、`conversation.chat.selection-actions` 的 `sidechat.selection`）；
// 删净五处声明（`sidechat` 资源 provider、`kind=sidechat` 的 tab 定义与关闭守卫、`sidechat.conversation` 子槽与
// body/title 座位、`sidebar.right.tab.guide.entry`、活动分节）与三条 `contextMenus`；
// 清单只有 `SidechatEndpointClient`（组挂载归装载行）与 `SidechatSlots` 两项；
// 开侧边会话时右栏出现 `session://<id>` 的会话 tab（`kind=session`）。
//
// 两个替身：`commandUi`（真行要 `remote.commands`，那是命令域的判据）与 `sessions`（真行要传输端）；
// `SidechatEndpoint` 的 `fork` 在「开侧边会话」那条里改写成固定值（组挂载与转发本身由清单里那两项判）。
// 右栏行与 tab 注册表用真的：`sidebar.right.pane.tab` 这一族槽位由右栏行**声明**，seat 走 `slots.inject`，
// 槽位没声明就不会触发 —— 替身右栏会让座位判据永远为 0（那不是本行的错，是夹具的错）。
import { bootstrapApplication, configure, inject, Injectable, type OnInit } from "@morlay/zephyr";
import { propertyOf, RemoteClient, ResourcesClient } from "@morlay/zephyr-app/contract";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished, vi } from "vitest";
import {
  ConfigFormsInMemory,
  installMemoryStorage,
  provideClientChain,
} from "@morlay/zephyr-app/ui";
import { CommandUiClient } from "@morlay/dsh-command/contract";
import {
  ConversationClient,
  SessionController,
  UiWorkspaceClient,
} from "@morlay/dsh-conversation/contract";
import { SidechatEndpoint } from "@morlay/dsh-conversation/endpoint";
import { SessionId } from "@morlay/dsh-session/endpoint";
import {
  ContextMenusClient,
  Locale,
  ShortcutsClient,
  SidebarRight,
  SidebarRightTabs,
  Slots,
  type SlotScopeAdapter,
  type StandardSourceBinding,
} from "@morlay/zephyr-ui/contract";
import {
  registerAtRuntime,
  SidebarRightDefault,
  type SlotsRuntimeFace,
} from "@morlay/zephyr-ui/ui";
import { UiConversation } from "../conversation/conversation.token.ts";
import { SessionSideTab, sessionAddressOf } from "../conversation/session-side-tab.tsx";
import { RightbarSeats } from "../shell/rightbar-seats.ts";
import { SidechatEndpointClient } from "../sidechat.endpoint.client.ts";
import { provideSidechatUi, SidechatSlots } from "../sidechat.provide.ts";
import { SidechatControl } from "../sidechat/sidechat.control.ts";
import { SidechatDictionary } from "../sidechat/sidechat.locales.ts";
import {
  SidechatInsertSeat,
  SidechatNoticeSeat,
  SidechatSelectionSeat,
} from "../sidechat/sidechat.view.tsx";

/** 命令表上捕获到的一条贡献（本 spec 只读 `/side` 那一条）。 */
interface SideCommand {
  readonly name: string;
  readonly ui?:
    | {
        readonly kind: string;
        readonly run?: (session: { readonly sessionId: SessionId }) => void;
      }
    | undefined;
}

/** `slots.entries` 收的位置键（生成物 `SlotMap` 的键）。 */
type SlotKey = Parameters<Slots["entries"]>[0];

/** 父会话与它的旁支子会话（`sessions.list` 的替身里那两条）。 */
const MAIN_ID = SessionId("main");
const CHILD_ID = SessionId("child-1");

/** 父会话与子会话各自的 `binding.ctx`（断言「用的是父会话的输入区」）。 */
const MAIN_CTX = { role: "main" };
const CHILD_CTX = { role: "child" };

/** 装配夹具用的空组件（只为声明位置）。 */
function Blank(): null {
  return null;
}

/** 测试用的位置声明行：两个 chat 动作位置在真实装配里由上游 `ui-conversation` 的座位声明。 */
@Injectable()
class DeclareChatActions implements OnInit {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  onInit(): void {
    registerAtRuntime(
      this.slots,
      {
        name: "main",
        key: "test-declare-chat-actions",
        children: {
          "conversation.chat.assistant-actions": { kind: "list", scope: "session" },
          "conversation.chat.selection-actions": { kind: "list", scope: "session" },
        },
      },
      Blank,
    );
  }
}

/**
 * 一个固定 key 的 session 作用域 adapter（右栏的「在屏会话」从它读）。
 * @param key - 当前在屏的会话 id。
 * @returns 作用域 adapter。
 */
function sessionScope(key: SessionId): SlotScopeAdapter {
  const snapshot: StandardSourceBinding = { key, hooks: {}, keyedHooks: {}, props: {} };
  const source = { getSnapshot: () => snapshot, subscribe: () => () => {} };
  return { current: source, bindingSource: () => source };
}

/** 本次装配的句柄。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly commands: readonly SideCommand[];
  /** `insertQuote` 收到的调用（父会话草稿 / 子会话草稿各一条路）。 */
  readonly quotes: readonly { readonly ctx: unknown; readonly text: string }[];
}

/**
 * 装一次这一行（真清单 `provideSidechatUi()`）。
 * @returns 装好的应用与命令表上收到的贡献（卸载由每条用例自己收口）。
 */
async function mount(): Promise<Mounted> {
  onTestFinished(installMemoryStorage());
  const commands: SideCommand[] = [];
  const quotes: { readonly ctx: unknown; readonly text: string }[] = [];
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      ...provideClientChain(configure(SidebarRightDefault, { onScreenScope: "session" })),
      // 右栏行 + 座位行：`sidebar.right.pane.tab` 这一族槽位由它们声明（seat 走 `slots.inject`，
      // 槽位没声明就不会触发）。替身右栏会让座位判据永远为 0 —— 那是夹具的错，不是本行的错。
      RightbarSeats,
      DeclareChatActions,
      // 右栏会话 tab 的资源 provider 与 `kind=session` 定义：fork 后 `openResourceIn` 找的就是它。
      SessionSideTab,
      {
        provide: CommandUiClient,
        useValue: {
          register(contribution: SideCommand) {
            commands.push(contribution);
            return () => {};
          },
          decorate: () => () => {},
          dismiss: () => {},
        },
      },
      {
        provide: SessionController,
        useValue: {
          list: {
            getSnapshot: () => ({
              byId: { [MAIN_ID]: {}, [CHILD_ID]: { origin: "side", parentId: MAIN_ID } },
            }),
          },
          // 父会话有绑定（`insertIntoMain` 用它拿输入区）；子会话没有。
          binding: (id: SessionId) => (id === MAIN_ID ? { ctx: MAIN_CTX } : undefined),
          // 右栏的每会话视图要 retain 一份会话引用（`SidebarSessionViews`）；fork 带引用时 retain 子会话。
          retain: () => ({
            ready: Promise.resolve(),
            binding: { ctx: CHILD_CTX },
            release: () => {},
          }),
          fork: async () => ({}),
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
          input: {
            for: (ctx: unknown) => ({
              insertQuote: (text: string) => {
                quotes.push({ ctx, text });
                return true;
              },
            }),
          },
          blocks: {},
          send: async () => {},
          updateQueue: async () => {},
          cancel: async () => {},
          loadOlder: async () => {},
          fileUploads: { getSnapshot: () => ({}), subscribe: () => () => {} },
          createDrafts: () => [],
        },
      },
      // 会话资源打开时才用（本 spec 不真开资源）：只要 `binding()` 给得出折叠开关就够。
      {
        provide: UiConversation,
        useValue: { binding: () => ({ setInheritedHistoryFolded: () => {} }) },
      },
      ...provideSidechatUi(),
    ],
    timeoutMs: 60_000,
  });
  return { app, commands, quotes };
}

describe("旁支会话（/side）的浏览器半", { timeout: 60_000 }, () => {
  test("清单七条：契约客户端形态、字典令牌、控制面、本仓行与三个座位（不再 fromCordis 上游整行）", () => {
    const list = provideSidechatUi();
    expect(list, "清单条数变了").toHaveLength(7);
    for (const row of [
      SidechatEndpointClient,
      SidechatControl,
      SidechatSlots,
      SidechatNoticeSeat,
      SidechatInsertSeat,
      SidechatSelectionSeat,
    ]) {
      expect(list, "清单缺了这条行 / 座位").toContain(row);
    }
    expect(
      list.some((entry) => propertyOf(entry, "provide") === SidechatDictionary),
      "字典令牌（inject(SidechatDictionary) 得 .t）不在清单里",
    ).toBe(true);
  });

  test("六项贡献都在：字典、/side 命令、快捷键、通知与弹窗、两条 chat 动作", async () => {
    const { app, commands } = await mount();
    try {
      const side = commands.find((command) => command.name === "side");
      expect(side, "/side 没进命令表：输入框里敲不出来").toBeDefined();
      expect(side?.ui?.kind, "/side 不是 action 型：选了它也不会去 fork").toBe("action");
      expect(typeof side?.ui?.run, "/side 没有 run：选了它不会有动作").toBe("function");

      const bindings = app
        .get(ShortcutsClient)
        .catalog.getSnapshot()
        .map((entry) => entry.id);
      expect(bindings, "快捷键 sidechat.new 没进目录").toContain("sidechat.new");

      const t = app.get(Locale).bind("sidechat");
      expect(t("command"), "sidechat 字典没注册（拿到的是键名）").not.toBe("command");

      const slots = app.get(Slots);
      const entriesOf = (name: SlotKey): readonly (string | undefined)[] =>
        slots.entries(name).map((entry) => entry.options.key ?? entry.options.id);
      expect(entriesOf("shell.overlay"), "通知与弹窗座位没注册").toContain("sidechat.notice");
      expect(
        entriesOf("conversation.chat.assistant-actions"),
        "助手回复动作（把子会话回复搬进父会话草稿）没注册",
      ).toContain("sidechat.insert");
      expect(
        entriesOf("conversation.chat.selection-actions"),
        "选中文字动作（带引用 fork）没注册",
      ).toContain("sidechat.selection");
    } finally {
      await app.dispose();
    }
  });

  test("五处声明与三条 contextMenus 都已删净：没有 sidechat 的 tab 类型、座位、资源与菜单", async () => {
    const { app } = await mount();
    try {
      const kinds = app
        .get(SidebarRightTabs)
        .entries()
        .map((tab) => tab.kind);
      expect(kinds, "右栏还有 sidechat 的 tab 类型").not.toContain("sidechat");
      expect(kinds, "右栏 tab 注册表没装起来").toContain("session");

      const slots = app.get(Slots);
      const entriesOf = (name: SlotKey): readonly (string | undefined)[] =>
        slots.entries(name).map((entry) => entry.options.key ?? entry.options.id);
      expect(entriesOf("sidebar.right.pane.tab"), "sidechat 的 tab body 还在").not.toContain(
        "sidechat",
      );
      expect(entriesOf("sidebar.right.pane.tab.title"), "sidechat 的 tab 标题还在").not.toContain(
        "sidechat",
      );
      expect(
        entriesOf("sidebar.right.tab.guide.entry"),
        "sidechat 的 guide 条目还在",
      ).not.toContain("sidechat");

      // 资源：`sidechat` 协议没人注册 → 未注册协议的地址是 `none`（上游 `ResourceRegistry` 的口径）。
      expect(
        app.get(ResourcesClient).source("dsh-resource://sidechat/session/child-1").getSnapshot()
          .status,
        "sidechat 的资源 provider 还在",
      ).toBe("none");

      expect(
        app.get(ContextMenusClient).registeredKinds.getSnapshot(),
        "三条 sidechat 右键菜单还在",
      ).not.toContain("sidechat");
    } finally {
      await app.dispose();
    }
  });

  // fork 走的是契约令牌注入的 `SidechatEndpoint`（清单里的客户端形态），组挂载仍归装载行 ——
  // 这条钉住两件事：契约面可注入，且 `remote.sidechat` 命名空间由装载行挂上了。
  test("fork 的契约面可注入，`remote.sidechat` 由装载行挂上", async () => {
    const { app } = await mount();
    try {
      const endpoint = app.get(SidechatEndpoint);
      expect(typeof endpoint.fork, "SidechatEndpoint.fork 没转发").toBe("function");
      expect(typeof endpoint.archiveUnused, "SidechatEndpoint.archiveUnused 没转发").toBe(
        "function",
      );
      const remote: unknown = app.get(RemoteClient);
      expect(
        propertyOf(remote, "sidechat"),
        "remote.sidechat 整个名字都没登记（$mount 没挂上）",
      ).toBeDefined();
    } finally {
      await app.dispose();
    }
  });

  test("开侧边会话：右栏出现那个会话的 tab（内容身份是 `session://<id>`）", async () => {
    const { app, commands } = await mount();
    const main = SessionId("main");
    try {
      app.get(Slots).installScope("session", sessionScope(main));
      expect(app.get(SidebarRight).mounted.getSnapshot(), "在屏会话没报上").toBe(main);
      vi.spyOn(app.get(SidechatEndpoint), "fork").mockResolvedValue({
        sessionId: SessionId("child-1"),
      });
      const side = commands.find((command) => command.name === "side");
      side?.ui?.run?.({ sessionId: main });
      const right = app.get(SidebarRight);
      await vi.waitFor(() => {
        expect(right.tabsIn(main), "/side 之后右栏没有开 tab").toHaveLength(1);
      });
      const tab = right.tabsIn(main)[0];
      expect(tab?.contentId, "右栏 tab 的内容身份不是会话资源地址").toBe(
        sessionAddressOf("child-1"),
      );
      expect(tab?.contentId, "地址形态").toBe("session://child-1");
      expect(tab?.kind, "右栏 tab 的类型不是 kind=session").toBe("session");
    } finally {
      await app.dispose();
    }
  });

  // 「引用到主对话」的接缝在 `insertIntoMain`：不是 `setDraft`，是父会话绑定上的 `insertQuote`。
  test("「引用到主对话」：走 `conversation.input.for(binding.ctx).insertQuote`（父会话的输入区草稿）", async () => {
    const { app, quotes } = await mount();
    try {
      const ok = app.get(SidechatControl).insertIntoMain(CHILD_ID, "  这条回复  ");
      expect(ok, "父会话在且未归档：应当插入成功").toBe(true);
      expect(
        quotes.map((quote) => quote.text),
        "插入走 insertQuote（不是 slot store 的草稿动作）",
      ).toEqual(["这条回复"]);
      expect(quotes[0]?.ctx, "用的是父会话绑定的 ctx").toBe(MAIN_CTX);
    } finally {
      await app.dispose();
    }
  });

  // 选中文字那条路：带引用 fork，子会话草稿里写进引用文本，右栏开它的会话项。
  test("带引用 fork：子会话草稿里写进引用文本，右栏出现 `session://<子 id>`", async () => {
    const { app, quotes } = await mount();
    try {
      app.get(Slots).installScope("session", sessionScope(MAIN_ID));
      vi.spyOn(app.get(SidechatEndpoint), "fork").mockResolvedValue({ sessionId: CHILD_ID });
      void (await app.get(SidechatControl).fork(MAIN_ID, "选中的一段"));
      expect(
        quotes.some((quote) => quote.text === "选中的一段" && quote.ctx === CHILD_CTX),
        "引用文本要写进子会话的草稿（retain 子会话的 binding.ctx）",
      ).toBe(true);
      const tabs = app.get(SidebarRight).tabsIn(MAIN_ID);
      expect(tabs, "右栏应开出一格会话项").toHaveLength(1);
      expect(tabs[0]?.contentId, "会话项的内容身份").toBe(sessionAddressOf("child-1"));
    } finally {
      await app.dispose();
    }
  });

  // 装第二次能成，就是第一次真的撤销干净了（tab 类型 id / 快捷键 id 撞车会在第二次装配时抛）。
  test("装卸两轮：第二次装配仍成功", async () => {
    const first = await mount();
    expect(
      first.app
        .get(SidebarRightTabs)
        .entries()
        .map((tab) => tab.kind),
      "第一次就没装出 kind=session 的 tab 类型",
    ).toContain("session");
    await first.app.dispose();
    const second = await mount();
    try {
      expect(
        second.commands.map((command) => command.name),
        "第二次装不出 /side：第一次的命令注册没撤销",
      ).toContain("side");
      expect(
        second.app
          .get(SidebarRightTabs)
          .entries()
          .map((tab) => tab.kind),
        "第二次装不出 kind=session：第一次的 tab 类型没注销",
      ).toContain("session");
    } finally {
      await second.app.dispose();
    }
  });
});
