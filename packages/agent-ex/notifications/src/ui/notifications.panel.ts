// 通知面板的身份与地址：`sidebar.panellist` 的条目 id、`main` 的条目键与 `@PageRoute` 的地址同一个值
// （点侧栏条目 `layout.selectPanel(id)` 切到 `main` 那一格，路由行再把地址规范化成 `/notifications`）。
//
// 单独一个小文件：store（系统通知被点后推地址）与视图（座位 / 面板）都读它，谁都不依赖谁。

/** 通知面板的 id（侧栏条目 / `main` 条目 / 地址三者同一个值）。 */
export const PANEL_ID = "notifications";

/** 通知面板的地址。 */
export const PANEL_PATH = "/notifications";

/** 侧栏面板清单里的位次（「对话管理」1、「设置」2，通知排在它们之后）。 */
export const PANEL_ORDER = 3;
