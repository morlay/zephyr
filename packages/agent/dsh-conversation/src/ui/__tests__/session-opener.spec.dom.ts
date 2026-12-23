// 判据：会话域的 opener 行把 `session` 作用域的 opener 注册进 `ScopeOpeners`——路由行按作用域名投射
// （`open("session", id)`），走的仍是 `uiWorkspace.openSession`（`session` 作用域的唯一写入口）；
// 注册随行撤销；没装 `ScopeOpeners`（不装路由行）时这一行照常可用。
import { bootstrapApplication, type App } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { UiWorkspaceClient } from "@morlay/dsh-conversation/contract";
import { SessionsClient } from "@morlay/dsh-session/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { ScopeOpeners, type ScopeOpener } from "@morlay/zephyr-ui/contract";
import { onTestFinished } from "vitest";
import { provideConversationUi } from "../conversation-ui.provide.ts";
import { SessionOpenerDefault } from "../session-opener.service.ts";

/**
 * `ScopeOpeners` 契约的测试面（按契约语义：同一 `scope` 重复注册抛、没有注册的 `scope` `open` 跳过不抛）。
 * 真实现由 `@morlay/zephyr-ui/ui` 的路由行那一份清单给；本 spec 的被测面是会话域这一侧的注册。
 */
class RecordingScopeOpeners extends ScopeOpeners {
  readonly openers = new Map<string, ScopeOpener>();

  override register(scope: string, opener: ScopeOpener): () => void {
    if (this.openers.has(scope)) throw new Error(`作用域 "${scope}" 的 opener 已经注册过`);
    this.openers.set(scope, opener);
    return () => {
      if (this.openers.get(scope) === opener) this.openers.delete(scope);
    };
  }

  override open(scope: string, key: string): void {
    // `ScopeOpener.open` 现在也收异步实现（zephyr-ui 的异步容忍）：替身同步转交，忽略返回值。
    void this.openers.get(scope)?.open(key);
  }
}

/** 一次装配的句柄：app、导航面收到的目标、`ScopeOpeners` 替身与「目录里出现一条摘要」的推手。 */
interface Mounted {
  readonly app: App;
  readonly opened: unknown[];
  readonly openers: RecordingScopeOpeners;
  /** 让目录里出现这个会话（并通知订阅者）：模拟首次 `refresh()` 到货。 */
  readonly publish: (id: string) => void;
}

/**
 * 装最小一步：会话作用域的 opener 行 + 会话导航面的替身 + `ScopeOpeners` 的替身（真导航面由
 * `provideWorkspaceUi()` 装，真 opener 表由路由行的清单给——两条都是调用方的前置行）。
 * @param withScopeOpeners - 是否装 `ScopeOpeners`（false = 不装路由行那一形态）。
 * @param known - 目录里一开始就有的会话 id（缺省含各用例要开的那些）。
 * @returns 装配句柄。
 */
async function mount(
  withScopeOpeners = true,
  known: readonly string[] = ["s-1", "s-2", "s-3", "s-4", "s-5", "s-gone"],
): Promise<Mounted> {
  const opened: unknown[] = [];
  const openers = new RecordingScopeOpeners();
  const ids = new Set(known);
  const listeners = new Set<() => void>();
  const publish = (id: string): void => {
    ids.add(id);
    for (const listener of listeners) listener();
  };
  const app = await bootstrapApplication({
    providers: [
      {
        provide: UiWorkspaceClient,
        useValue: {
          openSession: (target: unknown) => {
            opened.push(target);
          },
        },
      },
      {
        provide: SessionsClient,
        useValue: {
          list: {
            getSnapshot: () => ({
              byId: Object.fromEntries([...ids].map((id) => [id, { displayTitle: id }])),
            }),
            subscribe: (listener: () => void) => {
              listeners.add(listener);
              return () => {
                listeners.delete(listener);
              };
            },
          },
        },
      },
      ...(withScopeOpeners ? [{ provide: ScopeOpeners, useValue: openers }] : []),
      SessionOpenerDefault,
    ],
    timeoutMs: 20_000,
  });
  return { app, opened, openers, publish };
}

describe("会话域注册的 session 作用域 opener", () => {
  test('装配后 `ScopeOpeners.open("session", id)` 走到 `uiWorkspace.openSession(id)`', async () => {
    const { app, opened, openers } = await mount();
    onTestFinished(() => app.dispose());
    expect(openers.openers.has("session"), "`session` 作用域的 opener 要注册上").toBe(true);
    openers.open("session", "s-1");
    // 目标是品牌会话 id（不是裸字符串），而且走的是会话域既有的那一个导航入口。
    expect(opened).toEqual([SessionId("s-1")]);
  });

  test("未注册的 scope（如 `workspace`）`open` 不抛，也不调导航面", async () => {
    const { app, opened, openers } = await mount();
    onTestFinished(() => app.dispose());
    expect(() => {
      openers.open("workspace", "w-1");
    }, "没有 opener 的作用域跳过不抛").not.toThrow();
    expect(opened, "别的 scope 不该碰会话导航面").toEqual([]);
  });

  test("卸载后不再收到调用（注册随行撤销），同一清单再 boot 一次仍成立", async () => {
    const first = await mount();
    await first.app.dispose();
    expect(first.openers.openers.has("session"), "卸载要撤掉那条 opener 注册").toBe(false);
    first.openers.open("session", "s-gone");
    expect(first.opened, "卸载后的 open 不该再落到第一次的导航面").toEqual([]);

    const second = await mount();
    onTestFinished(() => second.app.dispose());
    second.openers.open("session", "s-2");
    expect(second.opened).toEqual([SessionId("s-2")]);
  });

  test("实现类已装且 `openSession` 与 `session` 作用域的 opener 同一条路径", async () => {
    const { app, opened, openers } = await mount();
    onTestFinished(() => app.dispose());
    const row = app.get(SessionOpenerDefault);
    expect(row, "装配后这一行要拿得到实例").toBeDefined();
    if (row === undefined) throw new Error("装配后这一行要拿得到实例");
    row.openSession("s-3");
    openers.open("session", "s-4");
    // 两条入口都落到同一个写面：`uiWorkspace.openSession`。
    expect(opened).toEqual([SessionId("s-3"), SessionId("s-4")]);
  });

  test("没装 `ScopeOpeners`（不装路由行的装配）：这一行照常可用，只是不注册 opener", async () => {
    const { app, opened } = await mount(false);
    onTestFinished(() => app.dispose());
    const row = app.get(SessionOpenerDefault);
    if (row === undefined) throw new Error("不装 ScopeOpeners 时这一行也要可用");
    row.openSession("s-5");
    expect(opened, "没有 ScopeOpeners 时这一行仍走同一条路径").toEqual([SessionId("s-5")]);
  });

  // 刷新 / 深链首帧：会话目录的首次 `refresh()` 还异步（`byId` 空），`retain(id)` 会抛 unknown session——
  // `open` 等目录里出现这条摘要再开，不 await、不抛（否则路由行同步投射那一帧白屏）。
  test("目录未就绪：`open` 不抛也不立刻开，目录出现该会话后再打开它", async () => {
    const { app, opened, openers, publish } = await mount(true, []);
    onTestFinished(() => app.dispose());
    expect(() => {
      openers.open("session", "s-late");
    }, "目录未就绪时 open 不该抛").not.toThrow();
    expect(opened, "目录里还没有它：先不开").toEqual([]);
    publish("s-late");
    expect(opened, "目录出现这条摘要后自动打开").toEqual([SessionId("s-late")]);
  });

  test("目录里已就绪的会话立刻开；还在等的会话随卸载撤掉（之后不再开）", async () => {
    const { app, opened, openers, publish } = await mount(true, ["s-ready"]);
    openers.open("session", "s-ready");
    expect(opened, "已就绪的会话立刻开").toEqual([SessionId("s-ready")]);
    openers.open("session", "s-never");
    expect(opened, "未就绪的会话先等着").toHaveLength(1);
    await app.dispose();
    publish("s-never");
    expect(opened, "卸载后不再打开").toHaveLength(1);
  });

  test("实现行进整装入口 `provideConversationUi()` 的清单", () => {
    expect(
      provideConversationUi(),
      "装配面只写 [...provideConversationUi()]，这一行要在里面",
    ).toContain(SessionOpenerDefault);
  });
});
