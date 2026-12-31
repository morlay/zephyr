// 旁支会话的三个座位与本仓组件（`shell.overlay` 的通知、助手回复动作、选中文字动作）。
//
// 按本仓格式重写（zephyr-ui 控件 + 本仓字典 + `@Seat` 座位），不再深引上游 `ui-sidechat` 的组件：
// - 通知：`Toast`（`text` / `tone` / `holdMs` / `actions` / `onDone` 一一对应），只渲通知，两个弹窗不存在；
// - 回复动作：`Tooltip` + 图标按钮，把子会话的定稿回复插回父会话草稿（行为走 `SidechatControl.insertIntoMain`）；
// - 选中文字动作：`Button`，点后带引用 fork 旁支会话，再清选区与收起浮动条。
/* oxlint-disable react/hooks -- `useSessions` / `useWorkspaces` / `useChat` / `useNotice` 是渲染器物化的框架 seats（不是 React hooks，条目的生命周期内稳定）。 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { inject, Injectable } from "@morlay/zephyr";
import { propertyOf } from "@morlay/zephyr-app/contract";
import { Button, IconButton, Toast, Tooltip } from "@morlay/zephyr-ui";
import { Check, Pencil } from "lucide-react";
import { Seat, SlotSeat, type SlotComponent } from "@morlay/zephyr-ui/contract";
import { ShellOverlaySlot } from "@morlay/zephyr-ui/ui";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { ConversationChatAssistantActionsSlot } from "../slots/dsh-client-ui-chat.slots.ts";
import { ConversationChatSelectionActionsSlot } from "../slots/dsh-message-quotes.slots.ts";
import { SidechatControl, type SidechatNotice } from "./sidechat.control.ts";
import { SidechatDictionary, type SidechatKey } from "./sidechat.locales.ts";

/** 一条会话摘要里本组件读的两项（`useSessions` 的 selector 入参按这个最小结构看）。 */
interface SideSummaryLike {
  readonly origin?: string;
  readonly parentId?: SessionId;
}

/** 会话目录里本组件读的那一面（`useSessions` 的 selector 入参）。 */
interface SessionListLike {
  readonly byId: Readonly<Record<string, SideSummaryLike | undefined>>;
}

/** 工作区列表里本组件读的那一项（`useWorkspaces` 的 selector 入参）。 */
interface WorkspacesLike {
  readonly archivedSessionIds: readonly SessionId[];
}

/** Chat 快照里本组件读的那一面（`nodes.values()` 里遍历全部已物化节点）。 */
interface ChatSnapshotLike {
  readonly nodes: { values(): readonly unknown[] };
}

/**
 * 一条助手回复的定稿文本（`turn-tail` 的 closing 里拼文本块）。
 *
 * 照上游 `ui-sidechat` 的口径：取 `messageId` 对应的 closing，早于继承历史分界（`inherited-history` 的 `anchorSeq`）的
 * 不算；没有或文本为空串都返回 `""`。
 * @param snapshot - Chat 快照。
 * @param messageId - 那条助手消息的 id。
 * @returns 定稿回复的纯文本。
 */
function finalizedReplyText(snapshot: ChatSnapshotLike, messageId: string): string {
  let dividerSeq = -1;
  let closing: unknown = null;
  for (const node of snapshot.nodes.values()) {
    const kind = propertyOf(node, "kind");
    if (kind === "inherited-history") {
      const anchor = propertyOf(node, "anchorSeq");
      if (typeof anchor === "number") dividerSeq = anchor;
      continue;
    }
    if (kind !== "turn-tail") continue;
    const candidate = propertyOf(propertyOf(node, "data"), "closing");
    if (propertyOf(propertyOf(candidate, "finalNode"), "messageId") === messageId) {
      closing = candidate;
    }
  }
  if (closing === null) return "";
  const seq = propertyOf(propertyOf(closing, "finalNode"), "seq");
  if (typeof seq !== "number" || seq <= dividerSeq) return "";
  const blocks = propertyOf(closing, "blocks");
  if (!Array.isArray(blocks)) return "";
  const parts: string[] = [];
  for (const block of blocks) {
    if (propertyOf(block, "kind") !== "text") continue;
    const text = propertyOf(block, "text");
    if (typeof text === "string") parts.push(text);
  }
  return parts.join("").trim();
}

/** 通知横幅组件拿到的平铺 props（`hooks.notice` 物化成 `useNotice`）。 */
interface NoticeToastProps {
  readonly useNotice: <S>(selector: (notice: SidechatNotice | null) => S) => S;
  readonly dismiss: () => void;
  readonly undoArchive: (sessionId: SessionId, reopenIn?: readonly SessionId[]) => void;
  readonly rename: (sessionId: SessionId, title: string) => Promise<void>;
  readonly closeRename: () => void;
  readonly stopAndArchive: (sessionId: SessionId) => Promise<void>;
  readonly closeArchiveConfirm: () => void;
  readonly t: (key: SidechatKey) => string;
}

/**
 * 旁支会话的通知横幅：`notice` 为 null 就是空（`Toast` 自己按 `holdMs` 淡出后调 `onDone`）。
 * @param props - 通知 hooks、`dismiss` 与文案函数。
 * @returns 横幅节点，或空。
 */
export function SidechatNoticeToast(props: NoticeToastProps): ReactNode {
  const notice = props.useNotice((value) => value);
  if (notice === null) return null;
  const undoId = notice.undoSessionId;
  const actions =
    undoId === undefined
      ? undefined
      : [
          {
            label: props.t("archive.undo"),
            onClick: () => {
              props.dismiss();
              props.undoArchive(undoId, notice.reopenIn);
            },
          },
        ];
  return (
    <Toast
      key={notice.serial}
      text={props.t(notice.key)}
      tone={notice.tone}
      holdMs={notice.holdMs}
      actions={actions}
      onDone={props.dismiss}
    />
  );
}

/** 助手回复动作拿到的平铺 props。 */
interface InsertActionProps {
  readonly sessionId: SessionId;
  readonly messageId: string;
  readonly useSessions: <S>(selector: (list: SessionListLike) => S) => S;
  readonly useWorkspaces: <S>(selector: (workspaces: WorkspacesLike) => S) => S;
  readonly useChat: <S>(selector: (snapshot: ChatSnapshotLike) => S) => S;
  readonly insertIntoMain: (sideSessionId: SessionId, text: string) => boolean;
  readonly t: (key: SidechatKey) => string;
}

/**
 * 助手回复上的「引用到主对话」动作：只在旁支会话里、父会话还在且未归档、且这条回复有定稿文本时渲染。
 * @param props - 会话与消息 id、三个目录/快照 hooks、插入回调与文案函数。
 * @returns 图标按钮（带气泡），或空。
 */
export function SidechatInsertAction(props: InsertActionProps): ReactNode {
  const { sessionId, messageId, insertIntoMain, t } = props;
  const parentId = props.useSessions((list) => {
    const side = list.byId[sessionId];
    const id = side?.origin === "side" ? side.parentId : undefined;
    return id !== undefined && list.byId[id] !== undefined ? id : undefined;
  });
  const eligible = props.useWorkspaces(
    (workspaces) => parentId !== undefined && !workspaces.archivedSessionIds.includes(parentId),
  );
  const text = props.useChat((snapshot) =>
    eligible ? finalizedReplyText(snapshot, messageId) : "",
  );
  const [inserted, setInserted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const onInsert = useCallback((): void => {
    if (!insertIntoMain(sessionId, text)) return;
    setInserted(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      setInserted(false);
    }, 1500);
  }, [insertIntoMain, sessionId, text]);
  if (!eligible || text === "") return null;
  const label = inserted ? t("action.insertedToMain") : t("action.insertToMain");
  return (
    <Tooltip label={label} side="bottom">
      <IconButton label={label} onClick={onInsert}>
        {inserted ? (
          <Check size={16} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <Pencil size={16} strokeWidth={1.5} aria-hidden="true" />
        )}
      </IconButton>
    </Tooltip>
  );
}

/** 选中文字动作拿到的平铺 props。 */
interface SelectionActionProps {
  readonly sessionId: SessionId;
  readonly readText: () => string | null;
  readonly clearSelection: () => void;
  readonly dismiss: () => void;
  readonly useSessions: <S>(selector: (list: SessionListLike) => S) => S;
  readonly forkWithQuote: (sessionId: SessionId, quoteText: string) => void;
  readonly t: (key: SidechatKey) => string;
}

/**
 * 选中文字的浮动条上的「侧边对话」按钮：只在主会话（不是 side、不是 subagent）里渲染。
 * @param props - 会话 id、选区三个回调、会话目录 hook、带引用 fork 回调与文案函数。
 * @returns 按钮，或空。
 */
export function SidechatSelectionAction(props: SelectionActionProps): ReactNode {
  const { sessionId, readText, clearSelection, dismiss, forkWithQuote, t } = props;
  const eligible = props.useSessions((list) => {
    const origin = list.byId[sessionId]?.origin;
    return origin !== "side" && origin !== "subagent";
  });
  if (!eligible) return null;
  const label = t("title");
  return (
    <Button
      type="button"
      size="sm"
      aria-label={label}
      onPointerDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => {
        const text = readText();
        if (text === null) {
          dismiss();
          return;
        }
        forkWithQuote(sessionId, text);
        clearSelection();
        dismiss();
      }}
    >
      {label}
    </Button>
  );
}

/** `shell.overlay` 的 `sidechat.notice` 座位：旁支会话的通知横幅。 */
@Injectable()
@Seat(ShellOverlaySlot, { entry: { id: "sidechat.notice" } })
export class SidechatNoticeSeat extends SlotSeat<typeof ShellOverlaySlot> {
  private readonly control: SidechatControl = inject(SidechatControl);

  private readonly dictionary: SidechatDictionary = inject(SidechatDictionary);

  /** @returns 通知 hooks、`dismiss` 与四个 no-op（改名 / 归档那几项已不在本仓）。 */
  protected override seatInject(): object {
    return {
      hooks: { notice: this.control.notice },
      dismiss: (): void => {
        this.control.dismiss();
      },
      // 三条右键菜单与归档 tab 都删了：这几项给 no-op（Toast 的 undo 动作因此不动作）。
      undoArchive: (): void => {},
      rename: async (): Promise<void> => {},
      closeRename: (): void => {},
      stopAndArchive: async (): Promise<void> => {},
      closeArchiveConfirm: (): void => {},
      t: (key: SidechatKey): string => this.dictionary.t(key),
    };
  }

  /** @returns 通知横幅组件。 */
  protected override seatComponent(): SlotComponent<never> {
    return SidechatNoticeToast;
  }
}

/** `conversation.chat.assistant-actions` 的 `sidechat.insert` 座位：把子会话的回复插回父会话草稿。 */
@Injectable()
@Seat(ConversationChatAssistantActionsSlot, { entry: { id: "sidechat.insert", order: 30 } })
export class SidechatInsertSeat extends SlotSeat<typeof ConversationChatAssistantActionsSlot> {
  private readonly control: SidechatControl = inject(SidechatControl);

  private readonly dictionary: SidechatDictionary = inject(SidechatDictionary);

  /** @returns 插入回调与文案函数。 */
  protected override seatInject(): object {
    return {
      insertIntoMain: (sideSessionId: SessionId, text: string): boolean =>
        this.control.insertIntoMain(sideSessionId, text),
      t: (key: SidechatKey): string => this.dictionary.t(key),
    };
  }

  /** @returns 助手回复动作组件。 */
  protected override seatComponent(): SlotComponent<never> {
    return SidechatInsertAction;
  }
}

/** `conversation.chat.selection-actions` 的 `sidechat.selection` 座位：选中文字带引用 fork 旁支会话。 */
@Injectable()
@Seat(ConversationChatSelectionActionsSlot, { entry: { id: "sidechat.selection", order: 100 } })
export class SidechatSelectionSeat extends SlotSeat<typeof ConversationChatSelectionActionsSlot> {
  private readonly control: SidechatControl = inject(SidechatControl);

  private readonly dictionary: SidechatDictionary = inject(SidechatDictionary);

  /** @returns 带引用 fork 的回调与文案函数。 */
  protected override seatInject(): object {
    return {
      forkWithQuote: (sessionId: SessionId, quoteText: string): void => {
        void this.control.fork(sessionId, quoteText);
      },
      t: (key: SidechatKey): string => this.dictionary.t(key),
    };
  }

  /** @returns 选中文字动作组件。 */
  protected override seatComponent(): SlotComponent<never> {
    return SidechatSelectionAction;
  }
}
