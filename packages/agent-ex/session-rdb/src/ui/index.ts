// better-session 的**浏览器半**出口（`@morlay/session-rdb/ui`）：装配函数 + 面内要暴露的类与类型。
//
// 只引 `./endpoint` 与 `@morlay/zephyr-app/ui`；不引包根（那里聚合了宿主实现）。
export { provideBetterSessionUi } from "./better-session.provide.ts";
export {
  ConversationManagerController,
  ConversationManagerRequestError,
  type ConversationManagerFace,
  type ConversationManagerRow,
  type ConversationManagerRowsPage,
} from "./conversation-manager/conversation-manager.controller.ts";
export {
  ConversationManagerPageView,
  ConversationManagerPanellistContribution,
} from "./conversation-manager/conversation-manager.view.tsx";
export {
  ConversationManagerLocales,
  type ConversationManagerTranslate,
} from "./conversation-manager/conversation-manager-locales.contribution.ts";
export {
  ConversationManagerPage,
  type ConversationManagerPageProps,
} from "./conversation-manager/conversation-manager-page.tsx";
export {
  NS as CONVERSATION_MANAGER_NS,
  PANEL_ID as CONVERSATION_MANAGER_PANEL_ID,
  PANEL_ORDER as CONVERSATION_MANAGER_PANEL_ORDER,
  en as conversationManagerEn,
  zh as conversationManagerZh,
  type ConversationManagerKey,
} from "./conversation-manager/locales.ts";
export { formatCount, formatPercent, formatTokens } from "./conversation-manager/format.ts";
export {
  EditMessageActionSeat,
  RetryTurnActionSeat,
} from "./session-editor/user-actions.seat.tsx";
export {
  NS as SESSION_EDITOR_NS,
  SessionEditorLocales,
  en as sessionEditorEn,
  zh as sessionEditorZh,
  type SessionEditorKey,
  type SessionEditorTranslate,
} from "./session-editor/locales.ts";
export { SessionEditorStore } from "./session-editor/session-editor.store.ts";
export { BetterSessionApi } from "./better-session.api.ts";
export type { SessionEditorFace } from "./session-editor/session-editor.face.ts";
export {
  UserMessageAction,
  type UserActionMode,
  type UserMessageActionProps,
} from "./session-editor/user-actions.view.tsx";
