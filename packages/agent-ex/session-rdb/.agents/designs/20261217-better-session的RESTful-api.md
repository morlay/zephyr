# better-session 的 RESTful API（`@morlay/session-rdb`）

状态：已实现——契约 / 实现行 / 浏览器调用面 / 装配与判据都已落盘
范围：`@morlay/session-rdb` 的 wire 面：`@ApiGroup("better-session", "v1")` 契约（合并原 `sessionAdmin` 15 个方法与 `sessionEdit/rewind`，共 16 条路由）、宿主实现行、浏览器调用面与框架 / dsh bundle 装配点。
非目标：不改 `SessionRdbStore` / `SessionAdmin` 等能力契约；不改存储与数据面；不改 `dsh-bundle` 的分层边界。
关联：[api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md) · [会话模式的 RESTful API](../../../session-mode/.agents/designs/20261217-会话模式的RESTful-api.md)。

## 一、决定

1. **两个 RemoteGroup 合成一个 `@ApiGroup("better-session", "v1")`**（基路径 `/api/better-session/v1`）：group 名用 `better-session`（不用 `session-admin` / `session`，避免与上游 `/api` 下已有路径及上游概念相撞）；16 个操作全部按 RESTful 资源建模。删掉 `sessionAdmin` 与 `sessionEdit` 两个 RemoteGroup（含 `@RemoteGroup` 声明与两个 `ui/*.endpoint.client.ts`）。
2. **REST 是唯一 wire 面**：浏览器 UI（对话管理页与编辑 / 重试动作）改走 `apiClient`（同源 baseURL）。
3. **资源映射**：

| 现在的 Remote 方法                 | RESTful 端点                                                                                                                                     | 语义                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| `sessionAdmin/rows`                | `GET /sessions`（query：`query` / `includeSubagents` / `updatedAfter` / `updatedBefore` / `origin` / `archived` / `page` / `pageSize`）          | 200 `SessionRowsValue`                |
| `sessionAdmin/delete`              | `DELETE /sessions/{sessionId}`                                                                                                                   | 200 `{ deleted }`                     |
| `sessionAdmin/bulkDelete`          | `DELETE /sessions`（query `sessionIds` 重复数组）                                                                                                | 200 `{ items }`（逐条，失败项带域码） |
| `sessionAdmin/import`              | `POST /session-imports`（body `{ zip, sessionId?, jobId? }`）                                                                                    | 201 `{ sessionId }` + `Location`      |
| `sessionAdmin/importMany`          | `POST /session-imports/batch`（body `{ zips, jobId? }`）                                                                                         | 200 `{ items }`                       |
| `sessionAdmin/export`              | `GET /sessions/{sessionId}/export`                                                                                                               | 200 `{ filename, zip }`               |
| `sessionAdmin/exportMany`          | `POST /session-exports`（body `{ sessionIds }`）                                                                                                 | 200 `{ items }`                       |
| `sessionAdmin/organize` / `vacuum` | `POST /maintenance-jobs`（body `{ kind: "organize" \| "vacuum", jobId?, vacuum? }`）                                                             | 202 `{ jobId }` + `Location`          |
| `sessionAdmin/organizeStatus`      | `GET /maintenance-jobs/{jobId}`                                                                                                                  | 200 `SessionOrganizeStatusValue`      |
| `sessionAdmin/cancel`              | `POST /jobs/{jobId}/cancel`                                                                                                                      | 200 `{ cancelled }`                   |
| `sessionAdmin/libraryStatus`       | `GET /library`                                                                                                                                   | 200 `SessionLibraryStatusValue`       |
| `sessionAdmin/consistency`         | `GET /consistency`                                                                                                                               | 200 `SessionConsistencyValue`         |
| `sessionAdmin/repair`              | `POST /sessions/{sessionId}/repairs`（body `{ action }`）                                                                                        | 200 `SessionRepairValue`              |
| `sessionAdmin/locate`              | `GET /sessions/{sessionId}/events`（query：`text` / `types` 重复数组 / `role` / `name` / `fromTime` / `toTime` / `fromSeq` / `toSeq` / `limit`） | 200 `SessionLocateValue`              |
| `sessionAdmin/usage`               | `GET /usage`（query `range`）                                                                                                                    | 200 `SessionUsageValue`               |
| `sessionEdit/rewind`               | `POST /sessions/{sessionId}/rewind`（body `{ atSeq?, eventSeq?, retractedUserMessageId?, replay?, restore? }`）                                  | 200 `SessionRewindValue`              |

4. **错误映射**：域失败的 `code`（`SessionFailure` 一族）保留到统一错误体的 `errors[0].code`；HTTP 状态按语义取——参数 / 窗口非法 → 400、会话不存在 → 404、冲突（如 seq 已被占用）→ 409、其余域失败 → 422。批量动作的逐条失败仍走 200 的 `items`（整批不回滚，现状不变）。
5. **契约与实现**：契约 `src/endpoint/better-session.endpoint.ts` 的 `BetterSessionEndpoint`（`@ApiGroup` + `@ApiRoute`）；宿主实现 `src/server/better-session.endpoint.ts` 的 `BetterSessionEndpointDefault`（`onInit` 里 `inject(ApiRouter).attach`），在 `provideBetterSessionServer()` 里替换原两行。旧 `session-admin.endpoint.ts` / `session-edit.endpoint.ts` 的公开形状（`SessionRowsRequest` / `SessionRewindRequest` 等）仍在 `./endpoint` 出口可达（跨包 import 不改名）。
6. **浏览器调用面是一条行**：`ui/better-session.api.ts` 的 `BetterSessionApi`（由 `provideBetterSessionUi()` 装上）构造 `apiClient(BetterSessionEndpoint, { baseURL, fetch? })`；baseURL 取 `ClientConnection` 的 `generation.getSnapshot().host.home`，fetch 可 `configure` 注入。`SessionEditorStore`、`ConversationManagerController` 及 `conversation-manager/` 下的调用点改注入它。删 `ui/session-edit.endpoint.client.ts` 与 `ui/conversation-manager/session-admin.endpoint.client.ts`。
7. **装配**：`provideApiGroups()` 已由 `provideFrameworkHost()` 装上（apps 形态）；`dsh-bundle/better-session` 的 `providers()` 增加 `provideApiGroups()`（与 `provideRemoteGroups()` 同处；本 bundle 不再声明 remote 组后，`RemoteHandlersDefault` / `provideRemoteGroups()` 是否仍需要按 self-sufficiency 与 `row-config.spec.ts` 的判据决定）。

## 二、现状事实

1. wire 面是 `sessionAdmin`（15 方法）与 `sessionEdit`（1 方法）两个 RemoteGroup：契约 `src/endpoint/session-admin.endpoint.ts` / `session-edit.endpoint.ts`；宿主 `src/server/session-admin.endpoint.ts` / `session-edit.endpoint.ts`；浏览器 `ui/conversation-manager/session-admin.endpoint.client.ts` / `ui/session-edit.endpoint.client.ts`。
2. 宿主装配：`provideBetterSessionServer()`（`src/server/better-session.provide.ts`）含两个端点行；dsh bundle `packages/dsh-bundle/better-session/src/dsh-bundle.ts` 的 `providers()` 装 `RemoteHandlersDefault` + `provideRemoteGroups()` + `provideBetterSessionServer()`。
3. 浏览器装配：`provideBetterSessionUi()`（`src/ui/better-session.provide.ts`）装两个端点客户端行；调用点有 `ui/session-editor/session-editor.store.ts` 与 `ui/conversation-manager/` 下的 controller / 视图。
4. api-group 载体在 `@morlay/zephyr-app`（`ApiRouter` / `provideApiGroups()` / `apiClient`）；`/api` 前缀内未命中交上游。

## 三、模块边界与接口

```mermaid
flowchart LR
  U[SessionEditorStore / ConversationManager] --> A[BetterSessionApi：apiClient(BetterSessionEndpoint)]
  A -->|fetch /api/better-session/v1| C[ConnectionDefault：/api 前缀 + admit]
  C --> R[ApiRouter：路由表 + openapi.json]
  R --> E[BetterSessionEndpointDefault：契约实现行]
  E --> D[SessionRdbStore / SessionAdmin / 作业服务]
```

1. **契约**（`@ApiGroup` + `@ApiRoute`）拥有：路径、方法、参数 / body、成功状态码、错误类；不拥有：业务语义。
2. **实现行**（`BetterSessionEndpointDefault`）拥有：参数到能力面调用的翻译、域失败到 `StatusError` 的映射、`router.attach`；不拥有：wire 匹配与准入。
3. **`BetterSessionApi`** 拥有：baseURL / fetch 装配与 `apiClient` 实例；不拥有：页面状态与缓存。
4. **调用点**只调 `BetterSessionApi` 的方法，不再注入契约类。

## 四、行为与边界

1. 作业：`POST /maintenance-jobs` 返回 202 + `Location: /api/better-session/v1/maintenance-jobs/{jobId}`；`GET /maintenance-jobs/{jobId}` 轮询状态；`POST /jobs/{jobId}/cancel` 对 import / 整理都生效。
2. 批量删除 / 批量导入导出：200 + `{ items }`，逐条失败带域码，整批不回滚。
3. 列表 `GET /sessions` 的 `page` / `pageSize` / 过滤项走 query；`types` / `sessionIds` 是重复 key 数组。
4. `GET /api/better-session/v1/openapi.json` 随组可用（载体现算），同 `/api` 准入。
5. 未装 `provideApiGroups()` 时 `/api/better-session/v1/*` 交回上游 404。
6. 旧组的删除不留残留：`@RemoteGroup` 与两个客户端行不再出现在 session-rdb。

## 五、验收判据

1. REST 契约与实现（真实 HTTP）：16 条路由的状态码与形状、作业 202 + 轮询、批量 `items`、400 / 404 / 409 / 422 映射、`openapi.json`：`src/endpoint/__tests__/better-session.spec.ts`。
2. 浏览器调用点走 `BetterSessionApi`（注入假 fetch）：对话管理页列表 / 删除 / 导入导出 / 整理轮询与编辑 / 重试动作的行为不变：`ui/session-editor/__tests__/*`、`ui/conversation-manager/__tests__/*`。
3. 旧组无残留：`rg -n 'SessionAdminEndpointClient|SessionEditEndpointClient|@RemoteGroup' packages/agent-ex/session-rdb` 零命中（`zephyr-app` 的用例字符串夹具可留）。
4. 回归：`pnpm exec vitest run packages/agent-ex packages/dsh-bundle apps/zephyr-custom packages/zephyr/zephyr-app` 全绿；`just lint`、`just audit` 全绿。

## 六、取舍

1. **保留两个 api-group**：否掉（用户定合成一个 `better-session`）。
2. **并存 RemoteGroup（UI 仍走 remote）**：否掉——同一服务两个真相。
3. **动作式路径（`/sessions/{id}/delete`）**：否掉——删除由 `DELETE`、恢复 / 重放由 `rewind` 的 body 表达。
4. **改能力契约 / 数据面**：否掉——扩展层红线。

## 七、不做与已知债

1. 不新增认证 / 授权策略：沿用 `/api` 前缀的准入。
2. 不改存储、迁移与作业实现本身，只搬 wire 面。
