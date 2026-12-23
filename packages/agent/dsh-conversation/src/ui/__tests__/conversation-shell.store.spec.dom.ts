// 判据（票 50）：`ConversationShellStore` 订 `Router.subscribeApplied`——`match.route.scope === "session"` 时把
// `params.view ?? 默认视图` 写进该会话的 store 实例（`setView`）；同值跳过（不再触发 store 更新）；
// 切会话（地址没 view 段）回默认视图；非 `session` 作用域的路由不动；卸载退订后不再变。
import type { RouterMatch } from "@morlay/zephyr-ui/contract";
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { onTestFinished, vi } from "vitest";
import { propertyOf } from "@morlay/zephyr-app/contract";
import {
  ConfigForms,
  Locale,
  Router,
  SlotsClient as Slots,
  type StoreDecl,
} from "@morlay/zephyr-ui/contract";
import { ConversationShellStore } from "../conversation/conversation-shell.store.ts";

/** 路由行的替身：`subscribeApplied` 的订阅面与当前匹配读口（推一次匹配结果就是路由同步完成一次）。 */
interface RouterProbe {
  readonly router: {
    subscribeApplied(listener: (match: RouterMatch) => void): () => void;
    match(): RouterMatch | undefined;
  };
  readonly applied: readonly RouterMatch[];
  readonly push: (match: RouterMatch) => void;
  readonly listeners: () => number;
}

/**
 * 造一个 `Router` 替身。
 * @returns 替身与推手。
 */
function routerProbe(): RouterProbe {
  const listeners = new Set<(match: RouterMatch) => void>();
  const applied: RouterMatch[] = [];
  let current: RouterMatch | undefined;
  return {
    router: {
      subscribeApplied: (listener: (match: RouterMatch) => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      // 当前匹配（store 的 `onInit` 按它补一次：首帧就在子视图地址上时先同步再被订阅）。
      match: () => current,
    },
    applied,
    push: (match: RouterMatch) => {
      current = match;
      applied.push(match);
      for (const listener of listeners) listener(match);
    },
    listeners: () => listeners.size,
  };
}

/** 一条会话页（有 `view` 段）的匹配结果。 */
function viewMatch(id: string, view: string | undefined): RouterMatch {
  return {
    route: {
      key: view === undefined ? "conversation" : "conversation-view",
      path: view === undefined ? "/conversations/{id}" : "/conversations/{id}/{view}",
      scope: "session",
    },
    params: view === undefined ? { id } : { id, view },
  };
}

/**
 * 按会话 id 建（或取缓存里的）会话 store 实例：渲染器物化走的就是 `store.create(scopeKey)`。
 * @param store - `ConversationShellStore.store`（handle 形态：有 `create`）。
 * @param sessionId - 会话 id。
 * @returns store 实例。
 */
function createInstance(store: StoreDecl, sessionId: string) {
  if (!("create" in store)) throw new Error("store 要给 create（EngineStoreHandle 形态）");
  return store.create(sessionId);
}

/**
 * 读实例快照里的 `view`（`StoreInstanceLike` 的快照面按 `unknown` 读）。
 * @param instance - store 实例。
 * @returns 当前的视图 id（没有就是 `undefined`）。
 */
function viewOf(instance: ReturnType<typeof createInstance>): unknown {
  return propertyOf(instance.getSnapshot(), "view");
}

/** 一次装配的句柄。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly store: ConversationShellStore;
  readonly probe: RouterProbe;
}

/**
 * 最小装配：会话壳 store + 三个替身契约面（slots / configForms / locale）+ 路由替身。
 * @returns 装配句柄。
 */
async function mount(): Promise<Mounted> {
  const probe = routerProbe();
  const app = await bootstrapApplication({
    providers: [
      { provide: Slots, useValue: { entries: () => [], subscribe: () => () => {} } },
      {
        provide: ConfigForms,
        useValue: {
          developerTools: { enabled: { getSnapshot: () => true, subscribe: () => () => {} } },
        },
      },
      { provide: Locale, useValue: { subscribe: () => () => {} } },
      { provide: Router, useValue: probe.router },
      ConversationShellStore,
    ],
    timeoutMs: 30_000,
  });
  const store = app.get(ConversationShellStore);
  if (store === undefined) throw new Error("ConversationShellStore 要装得上");
  return { app, store, probe };
}

describe("ConversationShellStore 的地址视图同步（Router.subscribeApplied）", () => {
  test("地址 `/conversations/abc/trajectory` 同步后：该会话的 store.view 变 `trajectory`；同值不再写", async () => {
    const { app, store, probe } = await mount();
    onTestFinished(async () => {
      await app.dispose();
    });
    const instance = createInstance(store.store, "abc");
    const changed = vi.fn();
    instance.subscribe(changed);
    probe.push(viewMatch("abc", "trajectory"));
    expect(viewOf(instance), "地址里的 view 写进 store").toBe("trajectory");
    expect(changed, "值变了：通知一次").toHaveBeenCalledTimes(1);
    probe.push(viewMatch("abc", "trajectory"));
    expect(changed, "同值跳过：不再写、不再通知").toHaveBeenCalledTimes(1);
  });

  test("切会话（地址没 view 段）→ 回默认视图 `chat`；非 session 作用域的路由不动", async () => {
    const { app, store, probe } = await mount();
    onTestFinished(async () => {
      await app.dispose();
    });
    const instance = createInstance(store.store, "abc");
    probe.push(viewMatch("abc", "trajectory"));
    expect(viewOf(instance)).toBe("trajectory");
    probe.push(viewMatch("abc", undefined));
    expect(viewOf(instance), "切会话回默认视图").toBe("chat");
    probe.push({
      route: { key: "settings", path: "/settings/{section}" },
      params: { section: "models" },
    });
    expect(viewOf(instance), "非 session 路由不改视图").toBe("chat");
  });

  test("实例晚建时按最近一次同步补一次；卸载退订后不再变", async () => {
    const { app, store, probe } = await mount();
    probe.push(viewMatch("late", "trajectory"));
    const late = createInstance(store.store, "late");
    expect(viewOf(late), "晚建的实例按最近一次同步补上").toBe("trajectory");
    await app.dispose();
    expect(probe.listeners(), "卸载后要退订").toBe(0);
    probe.push(viewMatch("late", undefined));
    expect(viewOf(late), "退订后不再变").toBe("trajectory");
  });
});
