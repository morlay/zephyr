// 会话体（视图区）的座位：影子 `conversation.session`（上游 `DefaultConversationViews` 那一格，缺省 0）。
//
// 视图 id 与上游同一口径：调用方显式给的 `view`（右栏会话 tab 的 `{ view: 'chat' }`）优先，否则取
// `store.view`（地址的 `view` 由 `ConversationShellStore` 订 `Router.subscribeApplied` 同步进去）→ 回退默认视图；
// 外面包上游 `ConversationRoot.module.css` 的 `.viewArea`（视图区要撑满并被输入区压住），`conversation.view`
// 按 `only: viewId` 渲染；其余照上游（空白会话不渲染视图区、owner 五成员）。
// 三处降级（拿不到上游 `apply` 闭包，记在设计的已知限制里）：`bindDraftPersistence` no-op（草稿不落持久化）；
// `inspectCall`/`inspectRequest` 给 `undefined`（不做「工具卡 / 请求 → 切 trajectory 定位」）；`viewRequest` 传 `null`。
/* oxlint-disable react/hooks -- `useConversationViews` / `useStore` / `useSession` / `useConversation` 是渲染器物化的框架标准 seats（条目的生命周期内稳定）。 */
import type { ReactNode } from "react";
import { inject, Injectable } from "@morlay/zephyr";
import { Seat, SlotSeat, type SlotComponent, type StoreDecl } from "@morlay/zephyr-ui/contract";
import { resolveActiveView } from "@deepseek-ai/dsh-client-ui-conversation/src/client/view-selection.ts";
import type { ViewTab } from "@deepseek-ai/dsh-client-ui-conversation/src/client/contract/views.ts";
import css from "@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css";
import { CONVERSATION_VIEW_KEY, ConversationShellStore } from "./conversation-shell.store.ts";
import { ConversationSessionSlot } from "../slots/dsh-client-ui-conversation.slots.ts";

/** 会话快照里本座位读的那几格（`ui-session` 的 `useSession`）。 */
interface SessionLike {
  readonly blank?: boolean;
  readonly awaitingFirstTurn?: boolean;
  readonly running?: boolean;
  readonly promptAttempted?: boolean;
}

/** 会话快照里本座位读的那一格（`ui-conversation` 的 `useConversation`）。 */
interface ConversationLike {
  readonly activeTargets?: ReadonlySet<string>;
}

/** 视图区组件拿到的平铺 props（只列本座位用到的成员）。 */
interface SessionViewProps {
  /** 调用方显式指定的视图（右栏会话 tab 固定 `chat`）；地址驱动的那一档没有它。 */
  readonly view?: string | undefined;
  readonly renderSlot: (key: string, owner: object, opts?: { only?: string }) => ReactNode;
  readonly useStore: <S>(selector: (state: { view: string | null }) => S) => S;
  readonly actions: { openView(view: string, focus: object): void; completeViewRequest(): void };
  readonly useConversationViews: <S>(selector: (tabs: readonly ViewTab[]) => S) => S;
  readonly useSession: <S>(selector: (session: SessionLike) => S) => S;
  readonly useConversation: <S>(selector: (conversation: ConversationLike) => S) => S;
}

/**
 * 相位是不是 blank（照上游 `conversationPhase`）：活跃目标、非空且已过首轮、或运行中 → 非 blank；
 * 否则 `promptAttempted` 为真算 engaging，其余是 blank。
 * @param session - 会话快照。
 * @param conversation - 会话内容快照。
 * @returns 是 blank 相位则为 true（与 `session.blank` 一起决定要不要渲染视图区）。
 */
function blankPhaseOf(session: SessionLike, conversation: ConversationLike): boolean {
  const active =
    (conversation.activeTargets?.size ?? 0) > 0 ||
    (session.blank !== true && session.awaitingFirstTurn !== true) ||
    session.running === true;
  return !active && session.promptAttempted !== true;
}

/**
 * 视图区：按 `viewId` 只渲染 `conversation.view` 那一格。
 * @param props - 渲染器给的平铺 props（session scope 标准 seat + store + inject 面）。
 * @returns 视图区，或空白会话时 `null`。
 */
export function SessionViewArea(props: SessionViewProps): ReactNode {
  const tabs = props.useConversationViews((value) => value);
  const selectedId = props.useStore((state) => state.view);
  const session = props.useSession((value) => value);
  const conversation = props.useConversation((value) => value);
  if (session.blank === true && blankPhaseOf(session, conversation)) return null;
  // 视图 id：显式给的 `view` 优先（照上游 `DefaultConversationViews` 的 `view ?? active?.id`）；
  // 否则取地址同步后的 `store.view`（与头部 `aria-selected` 同一份）。
  const viewId = props.view ?? resolveActiveView(tabs, selectedId)?.id;
  return (
    <div className={css.viewArea}>
      {viewId === undefined
        ? null
        : props.renderSlot(
            CONVERSATION_VIEW_KEY,
            {
              inspectCall: undefined,
              inspectRequest: undefined,
              viewRequest: null,
              openView: (view: string, focus: object) => {
                props.actions.openView(view, focus);
              },
              completeViewRequest: () => {
                props.actions.completeViewRequest();
              },
            },
            { only: viewId },
          )}
    </div>
  );
}

/** 会话体（视图区）的座位：影子 `conversation.session`（上游 `DefaultConversationViews` 那一格）。 */
@Injectable()
@Seat(ConversationSessionSlot, { priority: -1 })
export class ConversationSessionSeat extends SlotSeat<typeof ConversationSessionSlot> {
  private readonly shellStore: ConversationShellStore = inject(ConversationShellStore);

  /** @returns 会话 store handle（与头部那一格共用同一份）。 */
  protected override seatStore(): StoreDecl | undefined {
    return this.shellStore.store;
  }

  /** @returns 视图清单的源（与头部那一格共用同一份）+ `bindDraftPersistence` no-op + 地址里 `view` 的读口。 */
  protected override seatInject(): object {
    return {
      hooks: {
        conversationViews: this.shellStore.viewsSource,
        // 不做「工具卡 / 请求 → 切 trajectory 定位」：两个入口给 `undefined`。
        inspectCall: { getSnapshot: (): undefined => undefined, subscribe: () => () => {} },
        inspectRequest: { getSnapshot: (): undefined => undefined, subscribe: () => () => {} },
      },
      // 上游是 `inputHub.shell(sessionId)` 闭包，拿不到 → no-op。
      bindDraftPersistence: () => () => {},
    };
  }

  /** @returns 视图区的桥组件（`renderSlot` 的收键形态只在 `seatComponent` 这一支拿得到）。 */
  protected override seatComponent(): SlotComponent<never> {
    return SessionViewArea;
  }
}
