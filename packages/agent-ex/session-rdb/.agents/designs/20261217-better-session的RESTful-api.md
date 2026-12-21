# better-session 的 RESTful API（`@morlay/session-rdb`）

状态：已实现——`better-session` 一组十六条 REST 路由；契约、实现行与浏览器调用面都已落盘。
背景：本包的 wire 面是 `@ApiGroup("better-session", "v1")` 的十六条 REST 路由（基路径 `/api/better-session/v1`）；动作名没有资源与 HTTP 方法语义。
范围：`@morlay/session-rdb` 的 wire 面：`@ApiGroup("better-session", "v1")` 契约（16 条路由）、宿主实现行、浏览器调用面与框架 / dsh bundle 装配点。
非目标：不改 `SessionRdbStore` / `SessionAdmin` 等能力契约；不改存储与数据面；不改 `dsh-bundle` 的分层边界。
关联：[api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md) · [会话模式的 RESTful API](../../../session-mode/.agents/designs/20261217-会话模式的RESTful-api.md)。

## 一、决定

1. **wire 面是 `@ApiGroup("better-session", "v1")`**（基路径 `/api/better-session/v1`）：group 名用 `better-session`（不用 `session-admin` / `session`，避免与上游 `/api` 下已有路径及上游概念相撞）；16 个操作全部按 RESTful 资源建模。理由：动作名没有资源与 HTTP 方法语义。
2. **REST 是唯一 wire 面**：浏览器 UI（对话管理页与编辑 / 重试动作）改走 `apiClient`（同源 baseURL）。
3. **资源映射**：

| 契约方法                      | RESTful 端点                         | 成功响应                         |
| ----------------------------- | ------------------------------------ | -------------------------------- |
| `listSessions()`              | `GET /sessions`                      | 200 `SessionRowsValue`           |
| `deleteSession()`             | `DELETE /sessions/{sessionId}`       | 200 `{ deleted }`                |
| `bulkDeleteSessions()`        | `DELETE /sessions`                   | 200 `{ items }`                  |
| `rewindSession()`             | `POST /sessions/{sessionId}/rewind`  | 200 `SessionRewindValue`         |
| `repairSession()`             | `POST /sessions/{sessionId}/repairs` | 200 `SessionRepairValue`         |
| `locateSessionEvents()`       | `GET /sessions/{sessionId}/events`   | 200 `SessionLocateValue`         |
| `exportSession()`             | `GET /sessions/{sessionId}/export`   | 200 `{ filename, zip }`          |
| `createSessionImport()`       | `POST /session-imports`              | 201 `{ sessionId }` + `Location` |
| `createSessionImportsBatch()` | `POST /session-imports/batch`        | 200 `{ items }`                  |
| `exportSessions()`            | `POST /session-exports`              | 200 `{ items }`                  |
| `createMaintenanceJob()`      | `POST /maintenance-jobs`             | 202 `{ jobId }` + `Location`     |
| `getMaintenanceJob()`         | `GET /maintenance-jobs/{jobId}`      | 200 `SessionOrganizeStatusValue` |
| `cancelJob()`                 | `POST /jobs/{jobId}/cancel`          | 200 `{ cancelled }`              |
| `getLibraryStatus()`          | `GET /library`                       | 200 `SessionLibraryStatusValue`  |
| `getConsistency()`            | `GET /consistency`                   | 200 `SessionConsistencyValue`    |
| `getUsage()`                  | `GET /usage`                         | 200 `SessionUsageValue`          |

参数：

- query：`GET /sessions` 收 `query` / `includeSubagents` / `updatedAfter` / `updatedBefore` / `origin` / `archived` / `page` / `pageSize`；`DELETE /sessions` 收 `sessionIds`（重复数组）；`GET /sessions/{sessionId}/events` 收 `text` / `types`（重复数组）/ `role` / `name` / `fromTime` / `toTime` / `fromSeq` / `toSeq` / `limit`；`GET /usage` 收 `range`。
- body：`POST /session-imports` 收 `{ zip, sessionId?, jobId? }`；`POST /session-imports/batch` 收 `{ zips, jobId? }`；`POST /session-exports` 收 `{ sessionIds }`；`POST /maintenance-jobs` 收 `{ kind: "organize" | "vacuum", jobId?, vacuum? }`；`POST /sessions/{sessionId}/repairs` 收 `{ action }`；`POST /sessions/{sessionId}/rewind` 收 `{ atSeq?, eventSeq?, retractedUserMessageId?, replay?, restore? }`。
- 批量动作逐条失败仍在 200 的 `items` 里带域码（整批不回滚）。

4. **错误映射**：域失败的 `code`（`SessionFailure` 一族）保留到统一错误体的 `errors[0].code`；HTTP 状态按语义取——参数 / 窗口非法 → 400、会话不存在 → 404、冲突（如 seq 已被占用）→ 409、其余域失败 → 422。批量动作的逐条失败走 200 的 `items`（整批不回滚）。
5. **契约与实现**：契约 `src/endpoint/better-session.endpoint.ts` 的 `BetterSessionEndpoint`（`@ApiGroup` + `@ApiRoute`）；宿主实现 `src/server/better-session.endpoint.ts` 的 `BetterSessionEndpointDefault`（`onInit` 里 `inject(ApiRouter).attach`），在 `provideBetterSessionServer()` 里装这一行。公开形状（`SessionRowsRequest` / `SessionRewindRequest` 等）经 `./endpoint` 出口可达（跨包 import 的类名不变）。
6. **浏览器调用面是一条行**：`ui/better-session.api.ts` 的 `BetterSessionApi`（由 `provideBetterSessionUi()` 装上）构造 `apiClient(BetterSessionEndpoint, { baseURL, fetch? })`；baseURL 取 `ClientConnection` 的 `generation.getSnapshot().host.home`，fetch 可 `configure` 注入。`SessionEditorStore`、`ConversationManagerController` 及 `conversation-manager/` 下的调用点只调 `BetterSessionApi`。
7. **装配**：`provideFrameworkHost()` 带 `provideApiGroups()`（apps 形态）；`dsh-bundle/better-session` 的 `providers()` 也带 `provideApiGroups()`。

## 二、现状事实

1. wire 面是一个 `better-session` 组（`@ApiGroup("better-session", "v1")`，十六条 REST 操作）：契约 `src/endpoint/better-session.endpoint.ts`、宿主实现 `src/server/better-session.endpoint.ts`、浏览器调用面 `src/ui/better-session.api.ts`。
2. 宿主装配：`provideBetterSessionServer()`（`src/server/better-session.provide.ts`）含端点行 `BetterSessionEndpointDefault`；dsh bundle `packages/dsh-bundle/better-session/src/dsh-bundle.ts` 的 `providers()` 装 `RemoteHandlersDefault` + `provideApiGroups()` + `provideRemoteGroups()` + `provideBetterSessionServer()`。
3. 浏览器装配：`provideBetterSessionUi()`（`src/ui/better-session.provide.ts`）装 `BetterSessionApi` 一条行；调用点有 `ui/session-editor/session-editor.store.ts` 与 `ui/conversation-manager/` 下的 controller / 视图。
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
4. **调用点**只调 `BetterSessionApi` 的方法，不直接注入契约类。

## 四、行为与边界

1. 作业：`POST /maintenance-jobs` 返回 202 + `Location: /api/better-session/v1/maintenance-jobs/{jobId}`；`GET /maintenance-jobs/{jobId}` 轮询状态；`POST /jobs/{jobId}/cancel` 对 import / 整理都生效。
2. 批量删除 / 批量导入导出：200 + `{ items }`，逐条失败带域码，整批不回滚。
3. 列表 `GET /sessions` 的 `page` / `pageSize` / 过滤项走 query；`types` / `sessionIds` 是重复 key 数组。
4. `GET /api/better-session/v1/openapi.json` 随组可用（载体现算），同 `/api` 准入。
5. 未装 `provideApiGroups()` 时 `/api/better-session/v1/*` 交回上游 404。
6. 包里只有 `better-session` 一个 `@ApiGroup` 与 `BetterSessionApi` 一个调用面，没有第二套 wire 实现。

## 五、验收判据

1. REST 契约与实现一致：经 `apiClient` 打出的同一请求按资源映射得到状态码、资源形状与错误码。
2. 浏览器调用点只走 `BetterSessionApi`：baseURL 与 fetch 由它构造，调用点不注入契约类。
3. 包里只有 `better-session` 一个 `@ApiGroup`，没有第二套 wire 实现。

## 六、取舍

1. **保留两个 api-group**：否掉（用户定合成一个 `better-session`）。
2. **并存 RemoteGroup（UI 仍走 remote）**：否掉——同一服务两个真相。
3. **动作式路径（`/sessions/{id}/delete`）**：否掉——删除由 `DELETE`、恢复 / 重放由 `rewind` 的 body 表达。
4. **改能力契约 / 数据面**：否掉——扩展层红线。

## 七、不做与已知债

1. 不新增认证 / 授权策略：沿用 `/api` 前缀的准入。
2. 不改存储、迁移与作业实现本身，只搬 wire 面。
