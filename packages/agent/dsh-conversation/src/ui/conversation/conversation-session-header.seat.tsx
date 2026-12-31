// 会话头部的座位：影子 `conversation.session.header`（上游 `ConversationSessionHeader` 那一格，缺省 0）。
//
// 标题行与上游同构（直接复用上游 `ConversationRoot.module.css` 的类：`.titleRow` / `.titleCluster` / `.crumbs` /
// `.crumb` / `.crumbCurrent` / `.crumbSeg` / `.headerActions` / `.headerUtilities` / `.headerCorner` / `.tabs`）——
// 外层 `<header className={css.header}>` 由上游 `ConversationHeader` 提供，它按「有没有 `.tabs`」与
// `data-conversation-tabs` 定高与折行，所以那两条必须留着。
//
// 视图 tab 行用 zephyr-ui 的 `Tabs`（`@ui-sdk/react/tabs` 的 parts 铺 `aria-selected` / roving tabIndex /
// 禁用格跳过与方向键）：`value` 是 `resolveActiveView(tabs, store.view)?.id`（与视图区 `only` 同一份），
// `onChange` 走 `goView`（`Router.push`）；不再手写 `role="tab"` 与选中态类名，也不写裸 `<button>`。
//
// 内容上只做本仓要的：标题走 `.crumbs`（血缘面包屑不做，但 lineage 槽位按原版位置留着、没有注册者时为空）；
// 四个 `renderSlot`（lineage / actions / utilities / corner）在原版对应位置；不渲染 `views.actions`（More 菜单）、
// 不做 pin、不做 ResizeObserver 折行。
//
// 视图 tab 的文案：`chat` 那一格取本仓 `conversationViewTab` 字典（上游 `chat` 字典的 `view.chat` 是「对话」，
// 上游 namespace 的 zh 注册不了第二份），其余 id 回退条目自带的 label（原因见 `view-tab.locales.ts`）。
/* oxlint-disable react/hooks -- `useConversationViews` / `useStore` / `useSession` / `useSessions` 是渲染器物化的框架标准 seats（条目的生命周期内稳定）。 */
import type { ReactNode } from "react";
import { inject, Injectable } from "@morlay/zephyr";
import { Tabs } from "@morlay/zephyr-ui";
import {
  Router,
  Seat,
  SlotSeat,
  type SlotComponent,
  type StoreDecl,
} from "@morlay/zephyr-ui/contract";
import {
  DEFAULT_VIEW_ID,
  resolveActiveView,
} from "@deepseek-ai/dsh-client-ui-conversation/src/client/view-selection.ts";
import type { ViewTab } from "@deepseek-ai/dsh-client-ui-conversation/src/client/contract/views.ts";
import css from "@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css";
import { ConversationShellStore } from "./conversation-shell.store.ts";
import { ConversationSessionHeaderSlot } from "../slots/dsh-client-ui-conversation.slots.ts";
import { type ViewTabKey, ViewTabDictionary } from "./view-tab.locales.ts";

/**
 * 拼类名（`CSS Modules` 的取值是 `string | undefined`；空值不拼进去）。
 * @param names - 候选类名。
 * @returns 空格分隔的类名。
 */
function classNames(...names: readonly (string | undefined)[]): string {
  return names.filter((name) => name !== undefined && name !== "").join(" ");
}

/** 会话目录里本组件读的那一格（`useSessions` 的 selector 入参）。 */
interface SessionSummaryLike {
  readonly displayTitle?: string;
}

/** 本仓覆盖文案的视图 tab：视图 id → 字典键。没列到的 id 用条目自带的 label。 */
const VIEW_TAB_LABEL_KEYS: Readonly<Record<string, ViewTabKey>> = { chat: "view.chat" };

/**
 * 一格视图 tab 的文案：本仓覆盖得到的取字典，别的原样用条目的 label。
 * @param tab - 视图条目。
 * @param t - 本仓 `conversationViewTab` 字典的翻译座。
 * @returns tab 上显示的文案。
 */
function viewTabLabel(tab: ViewTab, t: (key: ViewTabKey) => string): string {
  const key = VIEW_TAB_LABEL_KEYS[tab.id];
  return key === undefined ? tab.label : t(key);
}

/** 会话头部组件拿到的平铺 props（只列本座位用到的成员）。 */
interface SessionHeaderProps {
  readonly renderSlot: (key: string, owner: object, opts?: { fallback?: ReactNode }) => ReactNode;
  readonly useStore: <S>(selector: (state: { view: string | null }) => S) => S;
  readonly useConversationViews: <S>(selector: (tabs: readonly ViewTab[]) => S) => S;
  /** 当前会话（session 作用域的标准 seat）：地址里没有会话参数时用它。 */
  readonly useSession: <S>(selector: (session: { readonly sessionId: string }) => S) => S;
  /** 会话目录（root 标准 seat）：标题取 `byId[sessionId].displayTitle`。 */
  readonly useSessions: <S>(
    selector: (list: {
      readonly byId: Readonly<Record<string, SessionSummaryLike | undefined>>;
    }) => S,
  ) => S;
  /** owner 的 `hideChrome`（空白会话只留角位）。 */
  readonly hideChrome?: boolean | undefined;
  readonly goView: (viewId: string, sessionId: string | undefined) => void;
  /** 本仓视图 tab 字典的翻译座。 */
  readonly t: (key: ViewTabKey) => string;
}

/**
 * tab 点击要推的地址：会话 id 取「地址里的 `id` ?? 当前会话 id」，默认视图不写段。
 * @param viewId - 视图 id（`conversation.view` 条目的身份）。
 * @param addressId - 地址里的会话参数（`/conversations/{id}` 的 `id`），地址还没落到会话页时没有。
 * @param fallbackSessionId - 当前会话 id（session 作用域的标准 seat）。
 * @returns 地址；两处都拿不到会话 id 时 `undefined`（不推地址）。
 */
export function viewAddressOf(
  viewId: string,
  addressId: string | undefined,
  fallbackSessionId: string | undefined,
): string | undefined {
  const sessionId = addressId ?? fallbackSessionId;
  if (sessionId === undefined || sessionId === "") return undefined;
  return viewId === DEFAULT_VIEW_ID
    ? `/conversations/${sessionId}`
    : `/conversations/${sessionId}/${viewId}`;
}

/**
 * 会话头部：标题行（crumbs + actions + utilities + corner）与视图 tab 行，结构与上游同构（类名来自上游 CSS Modules）。
 * @param props - 渲染器给的平铺 props（session scope 标准 seat + store + inject 面）。
 * @returns 头部节点。
 */
export function SessionHeaderArea(props: SessionHeaderProps): ReactNode {
  const tabs = props.useConversationViews((value) => value);
  const selectedId = props.useStore((state) => state.view);
  const sessionId = props.useSession((session) => session.sessionId);
  const title = props.useSessions((list) => list.byId[sessionId]?.displayTitle ?? sessionId);
  // 当前视图 = 地址同步后的 `store.view`（`conversation-shell.store.ts` 订 `Router.subscribeApplied` 写它），
  // 不再二次读 `router.match()`：与视图区的 `only` 同一份。
  const current = resolveActiveView(tabs, selectedId)?.id ?? tabs[0]?.id ?? "";
  const showChrome = props.hideChrome !== true;
  const showTabs = showChrome && tabs.length > 1;
  return (
    <>
      <div className={css.titleRow}>
        {showChrome ? (
          <>
            <div className={css.titleCluster}>
              <nav className={css.crumbs} aria-label={title}>
                <span className={css.crumbSeg}>
                  <span className={classNames(css.crumb, css.crumbCurrent)}>{title}</span>
                </span>
                {props.renderSlot(
                  "conversation.session.header.lineage",
                  { lineageSessionId: sessionId, displayTitle: title },
                  { fallback: null },
                )}
              </nav>
              <div className={css.headerActions}>
                {props.renderSlot("conversation.session.header.actions", {})}
              </div>
            </div>
            <div className={css.headerUtilities}>
              {props.renderSlot("conversation.session.header.utilities", {})}
            </div>
          </>
        ) : null}
        <div className={css.headerCorner} data-conversation-header-corner="">
          {props.renderSlot("conversation.session.header.corner", {})}
        </div>
      </div>
      {showTabs ? (
        // `.tabs` 与 `data-conversation-tabs` 是上游 `ConversationHeader` 定高与折行的钩子，`Tabs` 里没有这两个，所以留在外层。
        <div className={css.tabs} data-conversation-tabs="">
          <Tabs
            // 控件根节点即上游的 `.viewTabs`（`display: flex; flex-wrap: wrap; gap: 32px; min-width: 0`）：
            // 与上游同一份布局类，`.tabs` 里那一格才按上游的收缩与折行走。
            className={css.viewTabs}
            value={current}
            tabs={tabs.map((tab) => ({ value: tab.id, label: viewTabLabel(tab, props.t) }))}
            // `Tabs` 要一个无障碍名（上游 tablist 没有）：用会话标题，读屏读得出这是哪个会话的视图。
            label={title}
            onChange={(viewId) => {
              props.goView(viewId, sessionId);
            }}
          />
        </div>
      ) : null}
    </>
  );
}

/** 会话头部的座位：影子 `conversation.session.header`（上游 `ConversationSessionHeader` 那一格）。 */
@Injectable()
@Seat(ConversationSessionHeaderSlot, { priority: -1 })
export class ConversationSessionHeaderSeat extends SlotSeat<typeof ConversationSessionHeaderSlot> {
  private readonly shellStore: ConversationShellStore = inject(ConversationShellStore);

  /** 路由行（可选：不装路由行时 tab 点击不动作）。 */
  private readonly router = inject.optional(Router);

  /** @returns 视图 tab 文案的字典类（组件 `t` 座位的命名空间）。 */
  protected override seatLocale(): typeof ViewTabDictionary {
    return ViewTabDictionary;
  }

  /** @returns 会话 store handle（与视图区那一格共用同一份）。 */
  protected override seatStore(): StoreDecl | undefined {
    return this.shellStore.store;
  }

  /** @returns 视图清单的源（与视图区那一格共用同一份）+ pin / More 的空快照 + 两个地址读口。 */
  protected override seatInject(): object {
    return {
      hooks: {
        conversationViews: this.shellStore.viewsSource,
        // 不做 pin 与 More 菜单：这两个源恒为空。
        entryPins: { getSnapshot: (): readonly string[] => [], subscribe: () => () => {} },
        entryActions: { getSnapshot: (): boolean => false, subscribe: () => () => {} },
      },
      // 头部按钮打开会话走列表那一半（本仓壳不做）：空动作。
      open: () => {},
      // 会话 id 取「地址 param `id` ?? 当前会话 id」：地址还在 `/` 或反向投影没落地时前者没有。
      goView: (viewId: string, sessionId: string | undefined): void => {
        const router = this.router;
        if (router === undefined) return;
        const address = viewAddressOf(viewId, router.match()?.params.id, sessionId);
        if (address === undefined) return;
        router.push(address);
      },
    };
  }

  /** @returns 头部的桥组件（`renderSlot` 的收键形态只在 `seatComponent` 这一支拿得到）。 */
  protected override seatComponent(): SlotComponent<never> {
    return SessionHeaderArea;
  }
}
