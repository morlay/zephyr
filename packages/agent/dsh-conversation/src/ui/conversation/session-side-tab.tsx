// 右栏会话 tab（`session://<id>`）三件：`kind=session` 的 tab 定义、body 座位与「在右栏开一格会话项」的打开口。
//
// **不走 `useResource`**：上游 `ResourceRegistry` 只认 `dsh-resource://<type>/…` 地址（protocol 取 URL 的 host），
// 而会话项的内容身份是 `session://<id>`——`resources.source(address)` 的 protocol 解析不出、永远 `none`、provider
// 从不被调（真机症状：body 一直 `aria-busy` 的 loading）。所以 body 自己按 `tab.contentId` 解析会话 id、经注入面
// `retain`（`sessions.retain(id, { source: "session", facets: { conversation: true } })` + 折叠继承历史）拿引用，
// 卸载时 release——与上游 sidechat tab 的保留语义一致（`setInheritedHistoryFolded(true)`，释放时展回）。
//
// tab 标题走 `definition.title(address)`（上游 `tab-registry` 按它捕获 `TabRecord.title`），不另注册 `.title` 座位。
// 两处与上游的差别（本包没有对应依赖 / 不做）：地址不合法时 body 给一条错误态（上游 provider 不 yield）；
// 不做「归档子会话跳过保留并关 tab」那一段。
/* oxlint-disable react/hooks -- `useTabInfo` 是渲染器物化的框架 seats（条目的生命周期内稳定）；`retain` 的依赖只跟会话 id。 */
import { useEffect, useState, type ReactNode } from "react";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import css from "@deepseek-ai/dsh-client-ui-subagent/src/client/sidebar-chat/SidebarChat.module.css";
import { SessionsClient } from "@morlay/dsh-session/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { UiConversation } from "@morlay/dsh-conversation/contract";
import {
  Seat,
  SidebarRightSurfaces,
  SidebarRightTabsClient,
  SlotSeat,
  SlotsClient as Slots,
  slotKeyOf,
  type SlotComponent,
  type SlotSpec,
} from "@morlay/zephyr-ui/contract";
import {
  SidebarRightPaneTabSlot,
  registerAtRuntime,
  type SlotsRuntimeFace,
} from "@morlay/zephyr-ui/ui";
import { ConversationSessionSlot } from "../slots/dsh-client-ui-conversation.slots.ts";

// 上游 open map 的既定扩展点（不是往本仓接口加成员；上游 sidechat 在它包里同法合并这处）。
// oxlint-disable-next-line zephyr-types/no-module-augmentation -- 上游 open map 的既定扩展点（`SourceMap` 的来源名由生产者声明）；上游 sidechat 同法
declare module "@deepseek-ai/dsh-api-session-controller/client" {
  interface SessionReferenceSourceMap {
    /** 右栏 `session://<id>` 的会话 tab 保留（与 `mainView`、`sidechat` 并列的来源名）。 */
    session: unknown;
  }
}

/** 会话资源地址的前缀（右栏会话 tab 的 `contentId` 就是 `session://<id>`）。 */
export const SESSION_ADDRESS_PREFIX = "session://";

/** `kind=session` 的 tab 定义 id（也是 body 座位的 key）。 */
export const SESSION_TAB_ID = "session";

/**
 * 会话 id → 资源地址（`session://<编码后的 id>`）。
 * @param sessionId - 会话 id。
 * @returns 资源地址。
 */
export function sessionAddressOf(sessionId: string): string {
  return `${SESSION_ADDRESS_PREFIX}${encodeURIComponent(sessionId)}`;
}

/**
 * 资源地址 → 会话 id（异协议、空 id、带路径分隔符的地址都是 `undefined`）。
 * @param address - 候选资源地址。
 * @returns 会话 id，或 `undefined`。
 */
export function parseSessionAddress(address: string): SessionId | undefined {
  if (!address.startsWith(SESSION_ADDRESS_PREFIX)) return undefined;
  const encoded = address.slice(SESSION_ADDRESS_PREFIX.length);
  if (encoded === "" || /[/?#]/u.test(encoded)) return undefined;
  try {
    const decoded = decodeURIComponent(encoded);
    return decoded === "" ? undefined : SessionId(decoded);
  } catch {
    // 非法的百分号编码：当不认识的地址（与异协议同一条路）。
    return undefined;
  }
}

/**
 * 在右栏开一个会话项（`session://<id>`）。
 *
 * 上游 `openResource` / `openResourceIn` 只认 `dsh-resource://` 地址（`placeResource` 的 scheme 断言），
 * 而会话项的内容身份是 `session://<id>`，所以走 surface 的 store 动作（展开与按 `(kind, contentId)` 去重由它给）。
 * @param deps - 右栏 surface 面、会话目录与在屏会话 id。
 * @param deps.surfaces - 本层右栏扩展面（`surfaceOf`）。
 * @param deps.sessions - 会话目录（取 tab 标题）。
 * @param deps.main - 在屏会话 id（会话项落在它的右栏）。
 * @param childId - 要打开的会话 id。
 */
export function openSessionAside(
  {
    surfaces,
    sessions,
    main,
  }: {
    readonly surfaces: SidebarRightSurfaces;
    readonly sessions: SessionsClient;
    readonly main: SessionId;
  },
  childId: SessionId,
): void {
  const address = sessionAddressOf(childId);
  const title = sessions.list.getSnapshot().byId[childId]?.displayTitle ?? address;
  surfaces
    .surfaceOf(main)
    ?.actions.openContent(main, { kind: SESSION_TAB_ID, contentId: address, title }, () => {});
}

/** 右栏会话 tab 的机制行：注册 `kind=session` 的 tab 定义（`session://**`）。 */
@Injectable()
export class SessionSideTab implements OnInit, OnDispose {
  private readonly sessions: SessionsClient = inject(SessionsClient);

  private readonly tabs: SidebarRightTabsClient = inject(SidebarRightTabsClient);

  private dispose: (() => void) | undefined = undefined;

  /** 装配期：注册 tab 定义（随行撤销）。 */
  onInit(): void {
    this.dispose = this.tabs.register({
      id: SESSION_TAB_ID,
      kind: SESSION_TAB_ID,
      patterns: [`${SESSION_ADDRESS_PREFIX}**`],
      title: (address) => this.titleOf(address),
    });
  }

  /** 卸载：撤掉那条注册。 */
  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }

  /**
   * tab 标题：会话目录里的展示名，取不到时回落到地址本身。
   * @param address - 资源地址。
   * @returns 标题。
   */
  private titleOf(address: string): string {
    const id = parseSessionAddress(address);
    if (id === undefined) return address;
    return this.sessions.list.getSnapshot().byId[id]?.displayTitle ?? address;
  }
}

/** 一次会话保留（body 的注入面给的那一份）：引用本身（透传给 `SessionProvider`）与「展回继承历史并释放」。 */
export interface SessionRetention {
  readonly reference: unknown;
  readonly release: () => void;
}

/** 会话快照里本组件读的那几格（session 作用域的标准 seat `useSession`）。 */
interface ChatSessionLike {
  readonly sessionId: string;
  readonly blank?: boolean;
  readonly awaitingFirstTurn?: boolean;
  readonly running?: boolean;
  readonly promptAttempted?: boolean;
  /** 会话的打开态（`loading` / `open`）：区分 settling 与 hero 用。 */
  readonly openState?: string;
}

/** 会话内容快照里本组件读的那一格（`useConversation`）。 */
interface ChatConversationLike {
  readonly activeTargets?: ReadonlySet<unknown>;
}

/** 会话目录里本组件读的那一格（`useSessions` 的 `byId[id].blank`）。 */
interface ChatSessionListLike {
  readonly byId: Readonly<Record<string, { readonly blank?: boolean } | undefined>>;
}

/** 会话 tab 里那一段对话的工厂渲染面（渲染器给条目的 `renderFactorySlot`）。 */
type RenderFactorySlotOf = (
  key: string,
  owner: object,
  slots?: Readonly<Record<string, unknown>>,
) => ReactNode;

/** 会话 tab 里的 chat 面板组件拿到的平铺 props（只列用到的成员）。 */
interface SessionChatPanelProps {
  readonly useSession: <S>(selector: (session: ChatSessionLike) => S) => S;
  readonly useConversation: <S>(selector: (conversation: ChatConversationLike) => S) => S;
  readonly useSessions: <S>(selector: (list: ChatSessionListLike) => S) => S;
  readonly renderFactorySlot: RenderFactorySlotOf;
  /** 工作区选中（本仓会话 tab 不显示 Hero，工作区选择器不会出现：注入面给忽略实现）。 */
  readonly openWorkspace: (workspaceId: unknown, adopt: unknown) => Promise<void>;
}

/**
 * 嵌入的对话固定用 `chat` 视图区（照上游 `FixedChatConversationView`）：右栏会话 tab 不切轨迹视图。
 * @param props - 工厂 slot 的渲染面（`renderSlot` 由渲染器给）。
 * @returns 固定 `chat` 的 `conversation.session` 那一格。
 */
export function FixedChatConversationView(props: {
  readonly renderSlot: (key: string, owner: object) => ReactNode;
}): ReactNode {
  return <>{props.renderSlot("conversation.session", { view: "chat" })}</>;
}

/**
 * 会话 tab 里那一段对话（照上游 `ConversationSlotPanel`）：按该会话的相位算 `phase` / `hero`，
 * 调 `conversation.content` 工厂（`embedded` 形态，`views` 固定成 `chat`）。
 * @param props - 渲染器给的平铺 props（会话 / 内容 / 目录三个标准 seat、工厂渲染面与注入面）。
 * @returns 对话内容。
 */
export function SessionChatPanel(props: SessionChatPanelProps): ReactNode {
  const session = props.useSession((value) => value);
  const conversation = props.useConversation((value) => value);
  const summaryBlank = props.useSessions((list) => list.byId[session.sessionId]?.blank);
  const active =
    (conversation.activeTargets?.size ?? 0) > 0 ||
    (session.blank !== true && session.awaitingFirstTurn !== true) ||
    session.running === true;
  const shellPhase = active ? "active" : session.promptAttempted === true ? "engaging" : "blank";
  // 空白相位的两档：目录那行还没戴上（loading）算 settling；已打开或摘要就说空白算 hero。
  const settling =
    shellPhase === "blank" && session.openState === "loading" && summaryBlank !== true;
  const hero = shellPhase === "blank" && (session.openState === "open" || summaryBlank === true);
  const phase = settling ? "settling" : hero ? "hero" : "active";
  return (
    <>
      {props.renderFactorySlot(
        "conversation.content",
        { variant: "embedded", phase, hero, onWorkspaceSelected: props.openWorkspace },
        { slots: { views: FixedChatConversationView } },
      )}
    </>
  );
}

/** tab body 组件拿到的平铺 props（只列本座位用到的成员）。 */
interface SessionTabBodyProps {
  readonly useTabInfo: () => { readonly tab: { readonly contentId: string } };
  /** 保留一个会话（注入面：`sessions.retain` + 折叠继承历史，释放时展回）。 */
  readonly retain: (sessionId: SessionId) => SessionRetention;
  readonly SessionProvider: (props: {
    readonly session: unknown;
    readonly children?: ReactNode;
  }) => ReactNode;
  readonly renderSlot: (key: string, owner: object) => ReactNode;
}

/**
 * 右栏会话 tab 的 body（照上游 `SidebarChatTab`）：按 `tab.contentId` 解析会话 id 并保留它（`session://<id>`
 * 不是 `dsh-resource://`，`useResource` 的 registry 不认这种地址），外层是上游 `SidebarChat.module.css` 的
 * `.root`（`display: flex; width: 100%; height: 100%; min-width: 0; min-height: 0`——给足高度，输入框才在底部
 * 常驻而不是被内容撑出视口），`SessionProvider` 里渲染 `sidebar.session.chat` 那一格（它按该会话算相位再调
 * `conversation.content` 工厂）。
 * @param props - 渲染器给的平铺 props（tab 信息、保留回调、作用域 Provider 与子位置渲染面）。
 * @returns tab body 节点。
 */
export function SessionTabBody(props: SessionTabBodyProps): ReactNode {
  const { tab } = props.useTabInfo();
  const sessionId = parseSessionAddress(tab.contentId);
  const { SessionProvider, retain } = props;
  const [held, setHeld] = useState<SessionRetention | undefined>(undefined);
  // 保留是「订阅落地」的一步：渲染期先给加载态，effect 里拿到引用后切到 body（等价于上游 `useResource` 的订阅）；
  // 依赖只跟会话 id——`retain` 是注入面成员（每次渲染可能是新引用），放进依赖会每渲染 retain/release 一次。
  /* oxlint-disable react/set-state-in-effect, react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps -- 一次性订阅落地；依赖只看 sessionId（见上） */
  useEffect(() => {
    if (sessionId === undefined) return undefined;
    const retention = retain(sessionId);
    setHeld(retention);
    return () => {
      retention.release();
    };
  }, [sessionId]);
  /* oxlint-enable react/set-state-in-effect, react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps */
  if (sessionId === undefined) {
    return <p data-role="session-tab-status" role="alert" />;
  }
  if (held === undefined) {
    return <p data-role="session-tab-status" role="status" aria-busy="true" />;
  }
  return (
    <div className={css.root} data-sidebar-chat="" data-role="session-tab-body">
      <SessionProvider session={held.reference}>
        {props.renderSlot("sidebar.session.chat", {})}
      </SessionProvider>
    </div>
  );
}

/** tab body 里那一段对话的子位置键（本仓自造，session 作用域：在 `SessionProvider` 内拿该会话的标准 seats）。 */
export const SESSION_CHAT_POSITION = "sidebar.session.chat";

/** 右栏会话 tab 的 body 座位（`sidebar.right.pane.tab`，key = `session`）。 */
@Seat(SidebarRightPaneTabSlot, { entry: { entry: SESSION_TAB_ID } })
export class SessionSideTabBodySeat extends SlotSeat<typeof SidebarRightPaneTabSlot> {
  private readonly sessions: SessionsClient = inject(SessionsClient);

  private readonly uiConversation: UiConversation = inject(UiConversation);

  private readonly slots: SlotsRuntimeFace = inject(Slots);

  private disposeChat: (() => void) | undefined;

  /** 装配期：注册 `sidebar.session.chat` 的 occupant（按该会话算相位再调 `conversation.content` 工厂）。 */
  override onInit(): void {
    super.onInit();
    this.disposeChat = this.slots.inject(SESSION_CHAT_POSITION, () =>
      registerAtRuntime(
        this.slots,
        {
          name: SESSION_CHAT_POSITION,
          inject: () => ({
            // 右栏会话不显示 Hero（`embedded` 形态），工作区选择器不会出现：选中即忽略。
            openWorkspace: () => Promise.resolve(),
          }),
        },
        SessionChatPanel,
      ),
    );
  }

  /** 卸载：撤掉 `sidebar.session.chat` 的 occupant 与条目注册。 */
  override onDispose(): void {
    this.disposeChat?.();
    this.disposeChat = undefined;
    super.onDispose();
  }

  /**
   * 声明两格（都是 session 作用域，渲染器物化 `SessionProvider` 靠条目 children 里有 session 作用域的子位置）：
   * `conversation.session`（上游 `conversation.content` 工厂已声明，跳过不冲突）与 `sidebar.session.chat`。
   * @returns children 声明表。
   */
  protected override seatChildren(): Readonly<Record<string, SlotSpec>> {
    return {
      [slotKeyOf(ConversationSessionSlot)]: { kind: "single", scope: "session" },
      [SESSION_CHAT_POSITION]: { kind: "single", scope: "session" },
    };
  }

  /** @returns 保留回调（`sessions.retain` + 折叠继承历史；释放时展回再 release）。 */
  protected override seatInject(): object {
    return {
      retain: (sessionId: SessionId): SessionRetention => {
        const reference = this.sessions.retain(sessionId, {
          source: "session",
          facets: { conversation: true },
        });
        const conversation = this.uiConversation.binding(reference.binding);
        conversation.setInheritedHistoryFolded(true);
        return {
          reference,
          release: () => {
            conversation.setInheritedHistoryFolded(false);
            reference.release();
          },
        };
      },
    };
  }

  /** @returns tab body 的桥组件（`useTabInfo` / `SessionProvider` 只在渲染器给的全量 props 上）。 */
  protected override seatComponent(): SlotComponent<never> {
    return SessionTabBody;
  }
}
