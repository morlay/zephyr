// 会话壳的 store 与视图清单源：`conversation.session`（视图区）与 `conversation.session.header`（头部）两格共用同一份。
//
// 为什么要有这一行：两格都要同一个 `ConversationStore` handle（否则视图区的 `useStore(s => s.view)` 与头部的
// tab 点击不同步），而 handle 不能做模块级常量（共享状态要有 owner）。
//
// **地址 → store.view 的同步**（票 50）：路由行每次「地址 → 上游」同步完调 `Router.subscribeApplied`，这里订阅它；
// `match.route.scope === "session"` 时把 `params.view ?? 默认视图` 写进该会话的 store 实例（`setView`）。
// 同值跳过；**只读地址、不回写地址**。header 的 `aria-selected` 与视图区的 `only` 都读这份 `store.view`，
// 不再各自二次读 `router.match()`。
//
// **实例缓存**：`store.create(scopeKey)` 不缓存（上游 `defineStore` 的注释：实例唯一性由调用方负责），
// 渲染器 `host.storeOf` 按 handle × scopeKey 缓存一份——我们把 `create` 包装成走自己的缓存，
// 这样「地址同步写的那一份」与「渲染器物化的那一份」是同一个实例。
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import {
  ConfigForms,
  Locale,
  Router,
  SESSION_SCOPE_NAME,
  slotKeyOf,
  SlotsClient as Slots,
  type RouterMatch,
  type StoreDecl,
} from "@morlay/zephyr-ui/contract";
import type { ConversationStore } from "@deepseek-ai/dsh-client-ui-conversation/client";
import type { ViewTab } from "@deepseek-ai/dsh-client-ui-conversation/src/client/contract/views.ts";
import { createConversationStore } from "@deepseek-ai/dsh-client-ui-conversation/src/client/stores.ts";
import { DEFAULT_VIEW_ID } from "@deepseek-ai/dsh-client-ui-conversation/src/client/view-selection.ts";
import { ConversationViewSlot } from "../slots/dsh-client-ui-conversation.slots.ts";

/** `conversation.view` 位置的键（字面量：`Slots` 的 `entries` / `subscribe` 的键域是窄联合，收不了 `string`）。 */
export const CONVERSATION_VIEW_KEY = "conversation.view";

if (slotKeyOf(ConversationViewSlot) !== CONVERSATION_VIEW_KEY) {
  throw new Error("[conversation] ConversationViewSlot 的位置键与 CONVERSATION_VIEW_KEY 不一致");
}

/** 视图清单的快照源（内容不变时返回同一引用，`useSyncExternalStore` 才不重渲）。 */
export interface ViewsSource {
  getSnapshot(): readonly ViewTab[];
  subscribe(listener: () => void): () => void;
}

/** 会话 store 的实例（`createConversationStore().create(scopeKey)` 的产物）。 */
export type ConversationStoreInstance = ReturnType<
  ReturnType<typeof createConversationStore>["create"]
>;

/**
 * 视图清单（照上游 `apply.ts` 的 `viewTabs`）：`conversation.view` 的条目 id 与 label；
 * `configForms.developerTools.enabled` 为假时跳过 `trajectory`。
 * @param slots - `slots` 契约面。
 * @param developerTools - 开发者工具开关。
 * @returns 视图清单。
 */
function viewTabsOf(slots: Slots, developerTools: boolean): readonly ViewTab[] {
  return slots.entries(CONVERSATION_VIEW_KEY).flatMap((entry) => {
    const id = entry.options.id;
    if (id === undefined) return [];
    if (!developerTools && id === "trajectory") return [];
    const label = entry.options.label;
    return [{ id, label: typeof label === "function" ? label() : (label ?? id) }];
  });
}

/** 会话壳的 store 与视图清单源（两格共用；地址同步也写这一份实例）。 */
@Injectable()
export class ConversationShellStore implements OnInit, OnDispose {
  private readonly slots: Slots = inject(Slots);

  private readonly configForms: ConfigForms = inject(ConfigForms);

  private readonly locale: Locale = inject(Locale);

  /** 路由行（可选：不装路由行时地址同步这一路没有，store.view 全看界面动作）。 */
  private readonly router = inject.optional(Router);

  /** 会话 store 的 handle（`create` 走下面的缓存包装）。 */
  private readonly conversationStore: ConversationStore = createConversationStore();

  /** 按 scopeKey（会话 id）缓存的实例：渲染器物化的与地址同步写的是同一份。 */
  private readonly instances = new Map<string, ConversationStoreInstance>();

  /** 最近一次路由同步的命中结果（实例晚建时按它补一次 `setView`）。 */
  private lastMatch: RouterMatch | undefined = undefined;

  private disposeApplied: (() => void) | undefined = undefined;

  /** 会话 store handle（持久键 `dsh.conversation`）：两格 `seatStore()` 都交它，`create` 走缓存。 */
  readonly store: StoreDecl = {
    ...this.conversationStore,
    create: (scopeKey?: string) => this.instanceOf(scopeKey),
  };

  private snapshot: readonly ViewTab[] = [];

  /** 视图清单的源（订阅 `conversation.view` 位置、字典与开发者工具开关）。 */
  readonly viewsSource: ViewsSource = {
    getSnapshot: () => this.refresh(),
    subscribe: (listener) => {
      const offs = [
        this.slots.subscribe(CONVERSATION_VIEW_KEY, listener),
        this.locale.subscribe(listener),
        this.configForms.developerTools.enabled.subscribe(listener),
      ];
      return () => {
        for (const off of offs) off();
      };
    },
  };

  /** 装配期：订路由同步（不装路由行时跳过）；订阅后按当前已应用的匹配补一次（首帧 / 刷新就在子视图地址上）。 */
  onInit(): void {
    const router = this.router;
    if (router === undefined) return;
    this.disposeApplied = router.subscribeApplied((match) => {
      this.applyMatch(match);
    });
    const current = router.match();
    if (current !== undefined) this.applyMatch(current);
  }

  /**
   * 记下这次同步的命中结果，并把地址里的视图写进该会话的 store。
   * @param match - 路由同步的命中结果（`route` + `params`）。
   */
  private applyMatch(match: RouterMatch): void {
    this.lastMatch = match;
    const sessionId = match.route.scope === SESSION_SCOPE_NAME ? match.params.id : undefined;
    if (sessionId === undefined || sessionId === "") return;
    this.applyView(this.instanceOf(sessionId), match);
  }

  /** 卸载：退订路由同步，清掉实例缓存。 */
  onDispose(): void {
    this.disposeApplied?.();
    this.disposeApplied = undefined;
    this.instances.clear();
  }

  /**
   * 把一个路由命中结果里的视图写进该会话的 store（同值跳过；只读地址、不回写地址）。
   * @param instance - 该会话的 store 实例。
   * @param match - 路由同步的命中结果。
   */
  private applyView(instance: ConversationStoreInstance, match: RouterMatch): void {
    const view = match.params.view ?? DEFAULT_VIEW_ID;
    if (instance.getSnapshot().view === view) return;
    instance.actions.setView(view);
  }

  /**
   * 取（或建）一个会话的 store 实例；晚建时按最近一次路由同步补一次 `setView`。
   * @param scopeKey - 会话 id（根作用域是 `undefined`）。
   * @returns store 实例。
   */
  private instanceOf(scopeKey: string | undefined): ConversationStoreInstance {
    const key = scopeKey ?? "";
    const existing = this.instances.get(key);
    if (existing !== undefined) return existing;
    const created = this.conversationStore.create(scopeKey);
    this.instances.set(key, created);
    const match = this.lastMatch;
    if (
      match !== undefined &&
      match.route.scope === SESSION_SCOPE_NAME &&
      (match.params.id ?? "") === key
    ) {
      this.applyView(created, match);
    }
    return created;
  }

  /**
   * 重算视图清单；内容没变就返回上一次那份（引用稳定）。
   * @returns 视图清单。
   */
  private refresh(): readonly ViewTab[] {
    const next = viewTabsOf(this.slots, this.configForms.developerTools.enabled.getSnapshot());
    const same =
      next.length === this.snapshot.length &&
      next.every((tab, index) => {
        const previous = this.snapshot[index];
        return previous !== undefined && previous.id === tab.id && previous.label === tab.label;
      });
    if (!same) this.snapshot = next;
    return this.snapshot;
  }
}
