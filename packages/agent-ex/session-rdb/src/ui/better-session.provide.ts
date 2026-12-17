import { provide } from "@morlay/zephyr";
import { ConversationManagerController } from "./conversation-manager/conversation-manager.controller.ts";
import { ConversationManagerLocales } from "./conversation-manager/conversation-manager-locales.contribution.ts";
import { BetterSessionApi } from "./better-session.api.ts";
import {
  ConversationManagerPageView,
  ConversationManagerPanellistContribution,
} from "./conversation-manager/conversation-manager.view.tsx";
import { EditMessageActionSeat, RetryTurnActionSeat } from "./session-editor/user-actions.seat.tsx";
import { SessionEditorLocales } from "./session-editor/locales.ts";
import { SessionEditorStore } from "./session-editor/session-editor.store.ts";
import { EmptySessionReaper } from "./empty-session-reaper.ts";

// better-session 的浏览器半：两个消息动作（撤回回填 / 重试）与对话管理页；分叉的入口在回合末尾（上游）。
//
// 清单只收 Provider 类：`@Seat` 座位与 `@Injectable` 贡献行各自在 `onInit` 里注册，位置类在生成物里。
// 顺序 = 依赖：字典与 REST 调用面（`BetterSessionApi`）先，再是 store / 贡献 / 视图。
export const provideBetterSessionUi = provide([
  ConversationManagerLocales,
  SessionEditorLocales,
  // REST 调用面（`apiClient(BetterSessionEndpoint)`）：管理页与编辑动作都只经它走 wire。
  BetterSessionApi,
  SessionEditorStore,
  EmptySessionReaper,
  EditMessageActionSeat,
  RetryTurnActionSeat,
  ConversationManagerController,
  ConversationManagerPageView,
  ConversationManagerPanellistContribution,
]);
