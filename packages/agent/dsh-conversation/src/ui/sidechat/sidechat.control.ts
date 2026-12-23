// 旁支会话（`/side`）的控制面：通知 store 与三个动作（`fork` / `forkFromTarget` / `insertIntoMain`）。
//
// 归档、改名与归档通知的撤销给 no-op：三条右键菜单与活动分节已不在本仓，`renameTarget` / `archiveConfirm` 恒为
// null —— 重写后的 Toast 只渲通知，两个弹窗不存在。
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import { UiWorkspaceClient, type ConversationClient } from "@morlay/dsh-conversation/contract";
import { SidechatEndpoint } from "@morlay/dsh-conversation/endpoint";
import { SessionsClient } from "@morlay/dsh-session/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { SidebarRight, SidebarRightSurfaces } from "@morlay/zephyr-ui/contract";
import { conversationControllerOf } from "../conversation/conversation.controller.ts";
import { openSessionAside } from "../conversation/session-side-tab.tsx";
import { SidechatDictionary } from "./sidechat.locales.ts";

/** 侧边会话的 `source` 名（`SessionReferenceSourceMap` 已有 `sidechat`，与上游同一格）。 */
const SIDECHAT_SOURCE = "sidechat";

/** 本仓会发的那两条通知的键（字典里有它们的文案）。 */
export type SidechatNoticeKey = "createFailed" | "insertUnavailable";

/** 一条通知（Toast 的内容与寿命）。 */
export interface SidechatNotice {
  /** 序号：换一条就换 key，Toast 重挂。 */
  readonly serial: number;
  /** 字典键。 */
  readonly key: SidechatNoticeKey;
  /** `success`：前导图标换成成功勾；缺省按警告色。 */
  readonly tone?: "success";
  /** 淡出前的保持时长（毫秒）。 */
  readonly holdMs?: number;
  /** 有它时 Toast 带一条「撤销」动作（本仓暂不发，类型留着与上游同形）。 */
  readonly undoSessionId?: SessionId;
  /** 撤销后重新打开的会话（同 `undoSessionId`）。 */
  readonly reopenIn?: readonly SessionId[];
}

/** 手写的 notice store（本包没有 `@deepseek-ai/dsh-client-store` 依赖）。 */
export class NoticeStore {
  private value: SidechatNotice | null = null;

  private readonly listeners = new Set<() => void>();

  readonly getSnapshot = (): SidechatNotice | null => this.value;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * 写一条通知并通知订阅者。
   * @param next - 新的通知（`null` = 收起）。
   */
  set(next: SidechatNotice | null): void {
    this.value = next;
    for (const listener of this.listeners) listener();
  }
}

/** 旁支会话的控制面：行（`/side` 与快捷键）与三个座位都注入它。 */
@Injectable()
export class SidechatControl implements OnInit, OnDispose {
  /** 当前通知（`shell.overlay` 的座位读它渲染 Toast）。 */
  readonly notice = new NoticeStore();

  private readonly sessions: SessionsClient = inject(SessionsClient);

  private readonly sidebarRight: SidebarRight = inject(SidebarRight);

  /** 右栏的每会话 surface（本层扩展面）：会话项写进右栏走它的 store 动作。 */
  private readonly surfaces: SidebarRightSurfaces = inject(SidebarRightSurfaces);

  private readonly uiWorkspace: UiWorkspaceClient = inject(UiWorkspaceClient);

  /** `sidechat` 组的契约令牌（客户端形态由装载行挂；注入契约、不注入实现类）。 */
  private readonly endpoint: SidechatEndpoint = inject(SidechatEndpoint);

  /** 本行字典令牌（fork 的子会话标题前缀取 `title`）。 */
  private readonly dictionary: SidechatDictionary = inject(SidechatDictionary);

  /** `conversation` 控制器：运行期按名字取（那个名字归上游 `ConversationController`）。 */
  private conversation: ConversationClient | undefined;

  private serial = 0;

  private closed = false;

  /**
   * 装配期：按名字取 `conversation` 控制器（`insertIntoMain` 要用它的 `input.for(...).insertQuote`）。
   * @param ctx - 行 ctx。
   */
  onInit(ctx: Context): void {
    this.conversation = conversationControllerOf(ctx);
  }

  /** 卸载：之后不再发通知。 */
  onDispose(): void {
    this.dispose();
  }

  /**
   * 发一条通知。
   * @param key - 本仓字典里的文案键。
   */
  publish(key: SidechatNoticeKey): void {
    this.serial += 1;
    this.notice.set({ serial: this.serial, key });
  }

  /** 收起当前通知。 */
  dismiss(): void {
    this.notice.set(null);
  }

  /** 卸载：之后不再发通知。 */
  dispose(): void {
    this.closed = true;
    this.notice.set(null);
  }

  /**
   * fork 一个旁支会话，并在右栏开它的会话 tab（`session://<childId>`）。
   * @param sessionId - 源会话 id。
   * @param initialQuote - fork 后写进子会话草稿的引用文本。
   * @returns 有没有成。
   */
  async fork(sessionId: SessionId, initialQuote?: string): Promise<boolean> {
    if (this.closed) return false;
    const main = this.sidebarRight.mounted.getSnapshot();
    let childId: SessionId;
    try {
      const forked = await this.endpoint.fork({
        sessionId,
        titlePrefix: this.dictionary.t("title"),
      });
      childId = forked.sessionId;
    } catch {
      // fork 的失败（无 Turn、子会话来源等）统一给一条失败通知。
      this.publish("createFailed");
      return false;
    }
    let reference: ReturnType<SessionsClient["retain"]> | undefined;
    try {
      const conversation = this.conversation;
      if (initialQuote !== undefined && conversation !== undefined) {
        reference = this.sessions.retain(childId, {
          source: SIDECHAT_SOURCE,
          facets: { conversation: true },
          connection: false,
        });
        conversation.input.for(reference.binding.ctx).insertQuote(initialQuote);
      }
      if (main !== undefined) {
        openSessionAside({ surfaces: this.surfaces, sessions: this.sessions, main }, childId);
      }
      return true;
    } finally {
      reference?.release();
    }
  }

  /**
   * 从右栏目标 fork（快捷键那一条）：目标已不在屏就不做。
   * @param target - 右栏目标（会话 + 可选的 tab / 面板）。
   */
  forkFromTarget(target: Parameters<SidebarRight["isTargetCurrent"]>[0]): void {
    if (!this.sidebarRight.isTargetCurrent(target)) return;
    void this.fork(target.sessionId);
  }

  /**
   * 把子会话的回复文本搬进父会话的输入区草稿（必要时先把父会话换成当前会话）。
   * @param sideSessionId - 子会话 id。
   * @param text - 要插入的文本。
   * @returns 有没有成。
   */
  insertIntoMain(sideSessionId: SessionId, text: string): boolean {
    const trimmed = text.trim();
    if (this.closed || trimmed === "") return false;
    const list = this.sessions.list.getSnapshot();
    const side = list.byId[sideSessionId];
    const parentId = side?.origin === "side" ? side.parentId : undefined;
    if (parentId === undefined || list.byId[parentId] === undefined) {
      this.publish("insertUnavailable");
      return false;
    }
    if (
      this.sidebarRight.mounted.getSnapshot() !== parentId ||
      this.sessions.binding(parentId) === undefined
    ) {
      // 不 `flushSync`：父会话换成当前会话走会话导航面（路由行在时地址跟着走）。
      this.uiWorkspace.openSession(parentId);
    }
    const binding = this.sessions.binding(parentId);
    const conversation = this.conversation;
    if (binding === undefined || conversation === undefined) {
      this.publish("insertUnavailable");
      return false;
    }
    if (!conversation.input.for(binding.ctx).insertQuote(trimmed)) {
      this.publish("insertUnavailable");
      return false;
    }
    return true;
  }
}
