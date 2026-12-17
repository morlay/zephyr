// session-mode 的浏览器半装配：调用面（`SessionModeApi`）→ 读面 store → 两个视图（composer 的 chip、右栏面板）。
//
// 面板**不随会话自动打开**：右栏那一页只由用户自己从标签条的 guide 入口（`SessionModePanelTab`）打开。
// 会话切换只让面板正文重拉（视图自己的 effect），不动右栏选中的是哪个 tab。
import { provide } from "@morlay/zephyr";
import { SessionModeApi } from "./session-mode.api.ts";
import { SessionModeStore } from "./session-mode.store.ts";
import { SessionModeLocales } from "./session-mode-locales.contribution.ts";
import { SessionModePanelTab } from "./session-mode-panel-tab.ts";
import { SessionModeSeatView } from "./session-mode-seat.view.tsx";
import { SessionModePanelView } from "./session-mode-panel.view.tsx";

// 顺序 = 依赖：调用面先（store 注入它走 wire）；视图在最后（它们的 `onInit` 要注册到位置上）。
export const provideSessionModeUi = provide([
  // REST 调用面：baseURL 取 `ClientConnection` 的当前世代，fetch 可被用例替换。
  SessionModeApi,
  // 缓存与失效策略在 store：它只调 `SessionModeApi` 的方法。
  SessionModeStore,
  // 字典必须是第一条：tab 的标题/guide 文案都经它 bind。
  SessionModeLocales,
  // tab **类型**先注册：正文（PanelView）按同一个 key 挂到 `sidebar.right.pane.tab` 上。
  SessionModePanelTab,
  SessionModeSeatView,
  SessionModePanelView,
]);
