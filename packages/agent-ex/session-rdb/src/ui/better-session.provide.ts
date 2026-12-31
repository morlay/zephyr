import { provide } from "@morlay/zephyr";
import { ConversationManagerController } from "./conversation-manager/conversation-manager.controller.ts";
import { ConversationManagerLocales } from "./conversation-manager/conversation-manager-locales.contribution.ts";
import {
  ConversationsRouterBox,
  ConversationsRouterLink,
  ConversationsStatsRoute,
} from "./conversation-manager/conversation-manager.route.ts";
import { BetterSessionApi } from "./better-session.api.ts";
import {
  ConversationManagerPanellistContribution,
  ConversationsPage,
} from "./conversation-manager/conversation-manager.view.tsx";
import { EditMessageActionSeat, RetryTurnActionSeat } from "./session-editor/user-actions.seat.tsx";
import { SessionEditorLocales } from "./session-editor/locales.ts";
import { SessionEditorStore } from "./session-editor/session-editor.store.ts";
import { EmptySessionReaper } from "./empty-session-reaper.ts";

// better-session 的浏览器半：两个消息动作（撤回回填 / 重试）与会话管理页；分叉的入口在回合末尾（上游）。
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
  // 路由面的盒子（无依赖）：页面座位注入它，把「会话 / 统计」两个视图对到两条地址
  // （`/conversations` 与 `/conversations/stats`）；路由面由路由桥在 `onInit` 里填。
  ConversationsRouterBox,
  ConversationsPage,
  // 统计那条地址（同一个 `main` 键 `conversations` 的第二条地址）：一行登记，不是第二个座位。
  ConversationsStatsRoute,
  ConversationManagerPanellistContribution,
  // 路由桥排在页面座位之后：依赖排序因此把路由行（`provideRouter()`）留在页面座位之后，
  // 它的装配期校验（地址表 ↔ `main` 条目）才读得到 `conversations` 那一格。
  ConversationsRouterLink,
]);
