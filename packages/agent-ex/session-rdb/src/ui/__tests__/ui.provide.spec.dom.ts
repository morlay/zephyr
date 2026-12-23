// 装配面守护：浏览器半的装配函数装出两件事——两条 chat-node 渲染注册到 `conversation.chat.node`，
// 管理页的 main 面板与 nav 行按同一个 id 成对注册。
//
// 只装本面 + 最小的槽位宿主（`provideUi`），不引上游 client 行：那批产物是浏览器模块工厂，
// node 侧加载不了。
import type { ReactNode } from "react";
import { bootstrapApplication, without } from "@morlay/zephyr";
import { ConfigFormsInMemory, provideClientRemoteGroups } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import { RemoteClient, RemoteTransport } from "@morlay/zephyr-app/ui";
import { ClientConnection } from "@morlay/zephyr-app/contract";
import { clientConnectionStub } from "../../__tests__/support/api.ts";
import { describe, expect, test } from "@morlay/session-rdb/testing";
import { provideBetterSessionUi } from "../better-session.provide.ts";
import { LayoutDefault, LocaleDefault, provideUi } from "@morlay/zephyr-ui/ui";
import { Slots, Locale } from "@morlay/zephyr-ui/contract";

// 客户端行 `onInit` 会 `$mount` 本组的 descriptor。这一格**照上游 registry 的语义记账**：
// 同一个 `package` 注册两次直接抛（`typert: Remote package "X" is already registered`）——
// 那正是 dsh 形态里页面报「本页面的插件未能完成同步」的原因（两行写死同一个 npm 包名）。
// 让它在用例里当场红，而不是等真机。
const mountedPackages = new Set<string>();
const remoteStub = {
  $mount: async (contribution: { readonly package?: string }) => {
    const pkg = contribution.package;
    if (pkg !== undefined) {
      if (mountedPackages.has(pkg)) {
        throw new Error(`typert: Remote package "${pkg}" is already registered`);
      }
      mountedPackages.add(pkg);
    }
    return async () => {
      if (pkg !== undefined) mountedPackages.delete(pkg);
    };
  },
  invoke: async () => ({ ok: true, value: { sessionId: "s1", queuedTurns: 0 } }),
};

const sessionsStub = {
  refresh: async () => undefined,
  binding: () => undefined,
  scope: () => undefined,
  // 目录快照：空会话回收器在 `onInit` 里订阅它。这里给一份「没有主视图」的空目录，
  // 于是它这一路什么也不做（本用例判的是槽位注册，不是回收）。
  list: {
    getSnapshot: () => ({ ids: [], byId: {}, phase: "ready", projectionsBySession: {} }),
    subscribe: () => () => {},
  },
};

const workspaceStub = {
  archiveSession: async () => undefined,
  unarchiveSession: async () => undefined,
};

// 字典面：本包在视图 `onInit` 里注册两份字典。
//
// 替身照上游语义（`client/locale/src/client/index.ts:404-441`）：同一 ns + locale 二次注册抛，
// 返回的 disposer 摘掉本次注册的那几个 locale——这样「注册了没撤」在卸载之后还看得见。
const registered: string[] = [];
const dicts = new Map<string, Set<string>>();
const localeStub = {
  // 两档都要：`register(ns, dicts)` 与单语言的 `register(ns, locale, dict)`（上游 `client/locale/src/client/index.ts:404-441`）。
  register: (
    ns: string,
    entriesOrLocale: Readonly<Record<string, unknown>> | string,
    dict?: Readonly<Record<string, string>>,
  ) => {
    const entries =
      typeof entriesOrLocale === "string" ? { [entriesOrLocale]: dict } : entriesOrLocale;
    const locales = dicts.get(ns) ?? new Set<string>();
    dicts.set(ns, locales);
    for (const locale of Object.keys(entries)) {
      if (locales.has(locale)) {
        throw new Error(`locale namespace "${ns}" already has locale "${locale}"`);
      }
    }
    for (const locale of Object.keys(entries)) locales.add(locale);
    registered.push(ns);
    return () => {
      const owner = dicts.get(ns);
      if (owner === undefined) return;
      for (const locale of Object.keys(entries)) owner.delete(locale);
    };
  },
  bind: () => (key: string) => key,
  getSnapshot: () => ({ revision: 0 }),
  subscribe: () => () => {},
};

// 三个子槽的声明表与 root 宿主的注入面：形状照生产（`ui-chat` / `ui-layout` 给的就是这几格）。
// chat-node 那一格带 `inject`（上游 `ChatNodeInjected`：三个 hook 工厂）——声明里不写它，宿主就编不过。
const ROOT_CHILDREN = {
  // 动作行挂在**上游给独立插件的那一格**（`UserActionOwnerProps` 只交消息身份）。
  "conversation.chat.user-actions": { kind: "list", scope: "session" },
  "conversation.chat.node": {
    kind: "keyed",
    scope: "session",
    inject: {
      hooks: {
        turnData: () => unreadFixture("turnData"),
        disclosure: () => unreadFixture("disclosure"),
        groupAction: () => unreadFixture("groupAction"),
        presentation: () => unreadFixture("presentation"),
      },
    },
  },
  main: { kind: "keyed", scope: "root" },
  "sidebar.panellist": { kind: "list", scope: "root" },
} as const;

// root 宿主的注入面：本用例不断言它，给了也不会被调用。
const rootInjected = (): Record<string, never> => unreadFixture("root 的注入面");

/**
 * 用例里不该被调用的一处（声明面只要求「在场」，不要求被调用）。
 * @param what - 哪一处。
 * @returns 从不返回。
 * @throws 总是抛：它被调用就是用例写错了。
 */
function unreadFixture(what: string): never {
  throw new Error(`[spec] ${what} 不该被调用`);
}

/** root 宿主：把声明的子槽渲染出来（声明即授权，不渲染就等于没声明）。 */
function RootHost(props: { renderSlot(key: string, owner?: unknown): ReactNode }): ReactNode {
  return props.renderSlot("main");
}

/** 在场字典：namespace → 已注册的 locale（上游的 ns map 建了就不删，所以摘空之后仍以空集合在场）。 */
function liveDictionaries(): Record<string, string[]> {
  return Object.fromEntries([...dicts].map(([ns, locales]) => [ns, [...locales].sort()]));
}

describe("浏览器半的装配面", () => {
  test("同一个 package 挂两次就撞：这条替身真的按上游语义查重", async () => {
    // 上半段是自检：`remoteStub.$mount` 的记账如果哪天被改成「不记事」，上面那条断言就变成永远绿。
    // 上游语义见 vendor/.../typert/registry/src/service.ts:203。
    const dispose = await remoteStub.$mount({ package: "probeGroup" });
    await expect(remoteStub.$mount({ package: "probeGroup" })).rejects.toThrow(
      `typert: Remote package "probeGroup" is already registered`,
    );
    await dispose();
    // 撤掉之后能再挂：这条同时说明记账表是随 disposer 走的，不会把上一个用例的键留给下一个。
    const again = await remoteStub.$mount({ package: "probeGroup" });
    await again();
  });
  test("装出 user-actions 的一条动作注册与一对 main / sidebar.panellist 注册", async () => {
    const app = await bootstrapApplication({
      providers: [
        ...provideClientRemoteGroups(),
        ...provideUi(without(LocaleDefault), without(LayoutDefault)),
        ConfigFormsInMemory,
        { provide: ClientConnection, useValue: clientConnectionStub },
        { provide: RemoteClient, useValue: remoteStub },
        // 转发走 `transport`（我们的组不注册进上游 `remote`）；这里的调用面与上面同形。
        { provide: RemoteTransport, useValue: remoteStub },
        { provide: SessionController, useValue: sessionsStub },
        { provide: UiWorkspace, useValue: workspaceStub },
        { provide: Locale, useValue: localeStub },
        ...provideBetterSessionUi(),
      ],
      timeoutMs: 8_000,
    });
    const slots = app.get(Slots);
    try {
      // 位置由上游声明：这里按生产的 children 表形状先声明出来（`ui-chat` / `ui-layout` 在生产里给）。
      // 表是按 `SlotMap` 逐格校验的（`kind` / `scope` / 该位置共用的 `inject` 面都在内），
      // 所以这份替身要真的把那三格写对——`as never` 只是把「哪里不对」这件事藏到运行期。
      slots.register({ name: "root", inject: rootInjected, children: ROOT_CHILDREN }, RootHost);
      // 槽位声明之后再等一拍：`slots.inject` 的贡献在声明出现后才注册（微任务）。
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });

      // 动作行只占上游那一格（不再替换 chat-node 渲染）：编辑 / 重试各一条注册、locale 与行一致、inject 面在场。
      const actions = slots.entries("conversation.chat.user-actions");
      expect(actions).toHaveLength(2);
      for (const action of actions) {
        expect(action.locale).toBe("chat");
        expect(typeof action.inject).toBe("function");
      }
      // 反向：chat-node 的 `user` / `steering` 不再被我们覆盖（渲染归上游）。
      expect(slots.entries("conversation.chat.node")).toEqual([]);

      // nav 行与主面板的管理页同一个 id：layout 点 nav 行时要能在 main 里找到这个 key。
      // 管理页只占 `/conversations` 一格（会话地址归会话壳）。
      expect(slots.entries("main").map((entry) => entry.options.key)).toEqual(["conversations"]);
      const rows = slots.entriesOfSlot("sidebar.panellist");
      expect(rows.map((entry) => entry.options.id)).toEqual(["conversations"]);
      expect(rows[0]?.options.order).toBe(1);
      // nav 行标签来自本包字典（`panel` 键），与页面标题同一个绑定。
      expect(rows[0]?.options.label).toBeTypeOf("function");
      // 每个字典 namespace 只注册一次：上游对同一 namespace + locale 二次注册会抛。
      // 这里是**第二个 i18n namespace**（页面文案 / 消息动作行文案各一份），不是新增 slot 注册：
      // 上面 chat-node 的两条 keyed 注册数与 main / sidebar.panellist 的成对注册都没变。
      // 每份字典两个 locale 各一次 `register`（单语言那一档），按 namespace 归并就是两个。
      // 机制行（主题 / 右键菜单 / 文件拖拽 / 右栏）也各注册一份字典 ns；本包的两个 ns 必须在。
      expect([...new Set(registered)]).toEqual(
        expect.arrayContaining(["conversationManager", "sessionEditor"]),
      );
      // 本包的 wire 面已迁到 REST（`@ApiGroup("better-session", "v1")`）：不再有 remote 组的客户端行，
      // 因此一个 `$mount` 键都不该留下（上面的自检已把那一个 probe 键撤掉）。
      expect([...mountedPackages]).toEqual([]);
      // 机制行（主题 / 右键菜单 / 文件拖拽 / 右栏）的字典由 `LocaleRegistrar` 按生成物清单自动注册，
      // 所以这里只钉本包那两格（各自两档），不列机制的 ns。
      expect(liveDictionaries()).toMatchObject({
        conversationManager: ["en", "zh"],
        sessionEditor: ["en", "zh"],
      });
    } finally {
      await app.dispose();
    }
    // ② 卸载归零：行没了，它注册进上游 `locale` 的字典也必须走——留一份就会在重装本面时撞单占规则
    // （`locale namespace "conversationManager" already has locale "zh"`）。
    // 所有命名空间（本包 + 机制行）的 locale 都摘空：留一份重装本面时就撞单占规则。
    expect(
      Object.values(liveDictionaries()).every((locales) => locales.length === 0),
      "卸载归零：每个命名空间的 locale 都已摘空",
    ).toBe(true);
    expect(Object.keys(liveDictionaries())).toEqual(
      expect.arrayContaining(["conversationManager", "sessionEditor"]),
    );
    // 卸载归零：`$mount` 的 disposer 必须真的撤掉键，否则重装本面时第二行照样撞。
    expect([...mountedPackages], "卸载后不许留挂载键").toEqual([]);
  });
});
