# 会话模式的 RESTful API（`@morlay/session-mode`）

状态：已实现——session-mode 的 wire 面是 `@ApiGroup("session-mode", "v1")` 的十条 REST 路由。
背景：会话模式的 wire 面是 `@ApiGroup("session-mode", "v1")` 的十条 REST 路由（基路径 `/api/session-mode/v1`）；资源、方法与错误码要一次定清，浏览器 UI 只有 `apiClient` 一条调用面。
范围：session-mode 的 wire 面：`@ApiGroup` 契约、宿主实现行、浏览器调用面与框架 / dsh bundle 的装配点。
非目标：不改 `SessionMode` 能力契约（`src/contract/session-mode.contract.ts`）的成员语义；不改模式本体（配置、工具分组、投影）；不改 `dsh-bundle` 的分层边界。
关联：[api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md) · [会话模式的面板与流程](./20261116-会话模式的面板与流程.md)。

## 一、决定

1. **wire 面是 `@ApiGroup("session-mode", "v1")`**（基路径 `/api/session-mode/v1`）：10 个操作全部按 RESTful 资源建模。理由：动作名（`select` / `saveAsDefault` / `removeMode`）没有资源与 HTTP 方法语义，改由 `DELETE` / `PUT` / `PATCH` 表达谁在改哪份资源。
2. **REST 是唯一 wire 面**：浏览器 UI 改走 `apiClient`（同源 baseURL），不并存两套实现。
3. **资源映射**：

| 契约方法           | RESTful 端点                                 | 成功响应                       |
| ------------------ | -------------------------------------------- | ------------------------------ |
| `listModes()`      | `GET /modes`                                 | 200 `{ default, modes }`       |
| `createMode()`     | `POST /modes`                                | 201 + `Location` + `{ id }`    |
| `deleteMode()`     | `DELETE /modes/{modeId}?sessionId=…`         | 200 `{ mode }`（会话回落模式） |
| `catalog()`        | `GET /catalog`                               | 200 `{ tools, skills }`        |
| `getActive()`      | `GET /sessions/{sessionId}/mode`             | 200 `SessionModeActiveState`   |
| `selectMode()`     | `PUT /sessions/{sessionId}/mode`             | 200 `{ mode }`                 |
| `patchOverrides()` | `PATCH /sessions/{sessionId}/mode/overrides` | 200 `SessionModeActiveState`   |
| `applyConfig()`    | `PUT /sessions/{sessionId}/mode/overrides`   | 200 `SessionModeActiveState`   |
| `saveConfig()`     | `PUT /sessions/{sessionId}/mode/defaults`    | 200 `SessionModeActiveState`   |
| `saveAsDefault()`  | `POST /sessions/{sessionId}/mode/defaults`   | 200 `SessionModeActiveState`   |

请求体：`createMode` 收 `SessionModeCreateBody`（`{ sessionId, code, name? }`），`selectMode` 收 `{ mode }`，`patchOverrides` 收 `SessionModePatch`（字段值 `null` 即清掉该字段的会话覆盖），`applyConfig` / `saveConfig` 收整份 `ModeConfig`，`saveAsDefault` 无体。

4. **错误映射**：会话不存在 → 404 `SessionNotFound`；模式不存在 → 404 `ModeNotFound`；已有 turn 不可切 → 409 `SessionModeNotEditable`；不可删模式 → 409 `ModeNotDeletable`。类型与形状在 `src/contract/session-mode-shapes.ts`（`./endpoint` 转出）。
5. **契约与实现的位置**：契约 `src/endpoint/session-mode.endpoint.ts`（类名 `SessionModeEndpoint`，`@ApiGroup` / `@ApiRoute`）；宿主实现 `src/server/session-mode.endpoint.ts`（`SessionModeEndpointDefault`，`onInit` 里 `inject(ApiRouter).attach(...)`）；两端形状经 `./endpoint` 转出。
6. **浏览器调用面是一条行**：`ui/session-mode.api.ts` 的 `SessionModeApi`（由 `provideSessionModeUi()` 装上）构造 `apiClient(SessionModeEndpoint, { baseURL, fetch? })`；baseURL 取 `ClientConnection` 的 `generation.getSnapshot().host.home`（浏览器即页面 origin），fetch 可用 `configure` 注入。`SessionModeStore` 注入它。
7. **装配**：`provideFrameworkHost()` 带 `provideApiGroups()`；`dsh-bundle/dsh-session-mode-profile` 的 `providers()` 也带 `provideApiGroups()`。headless 用 `provideSessionMode(without(SessionModeEndpointDefault))` 剔掉 REST 端点行。

## 二、现状事实

1. wire 面是 `@ApiGroup("session-mode", "v1")` 的十条 REST 路由：契约 `src/endpoint/session-mode.endpoint.ts`（`SessionModeEndpoint`）、宿主 `src/server/session-mode.endpoint.ts`（`SessionModeEndpointDefault`）、浏览器调用面 `ui/session-mode.api.ts` + `ui/session-mode.store.ts`。
2. 宿主装配：`provideSessionMode()`（包根，含 `SessionModeEndpointDefault`，要 `provideApiGroups()`）；`apps/zephyr-custom` 经 `provideFrameworkHost()`；dsh bundle 经 `provideApiGroups()` + `provideRemoteGroups()` + `provideSessionMode()`。
3. api-group 载体在 `@morlay/zephyr-app`：`ApiRouter` 契约、`provideApiGroups()` 装配行、`apiClient`（`@morlay/zephyr-app/api`）；`/api` 前缀内未命中交上游。
4. 跨包引用：`packages/dsh-bundle/dsh-session-mode-profile`、`apps/zephyr-custom/src/client/client.provide.ts` 与 `src/zephyr.provide.ts`。

## 三、模块边界与接口

```mermaid
flowchart LR
  S[SessionModeStore] --> A[SessionModeApi：apiClient(SessionModeEndpoint)]
  A -->|fetch /api/session-mode/v1| C[ConnectionDefault：/api 前缀 + admit]
  C --> R[ApiRouter：路由表 + 每组 openapi.json]
  R --> E[SessionModeEndpointDefault：契约实现行]
  E --> M[SessionMode 服务（能力契约）]
```

1. **契约**（`@ApiGroup` + `@ApiRoute`）拥有：路径、方法、参数与 body、成功状态码、错误类；不拥有：业务语义。
2. **实现行**（`SessionModeEndpointDefault`）拥有：把 `SessionMode` 服务的结果 / 失败翻成 `ApiResult` / `StatusError`，并在 `onInit` 里 `router.attach`；不拥有：wire 匹配与准入。
3. **`SessionModeApi`** 拥有：baseURL / fetch 的装配与 `apiClient` 实例；不拥有：缓存与刷新策略（在 `SessionModeStore`）。
4. **`SessionModeStore`** 只调 `SessionModeApi` 的方法，不直接注入契约类。

## 四、行为与边界

1. 切换（`PUT /sessions/{sessionId}/mode`）成功 200 `{ mode }`；已有 turn 的会话拒绝 → 409；未知模式 → 404；会话不在场 → 404。
2. `DELETE /modes/{modeId}?sessionId=…` 删除后返回 200 `{ mode }`（会话回落模式）；非「另存为」出来的模式 → 409。
3. 写面失败沿用统一错误体 `{ code, msg, errors[] }`，`apiClient` 抛 `ResponseError`；UI 的失败文案沿用 `ui/locales.ts`。
4. `GET /api/session-mode/v1/openapi.json` 随组可用（载体现算），同 `/api` 准入。
5. 未装 `provideApiGroups()` 时 `/api/session-mode/v1/*` 交回上游 404（与不装该行时一致）。
6. headless 装配（`without(SessionModeEndpointDefault)`）不挂 REST 路由，其它行照常。

## 五、验收判据

1. REST 契约与实现一致：经 `apiClient` 打出的同一请求按资源映射得到状态码、资源形状与错误码。
2. 浏览器调用只走 `SessionModeApi`：baseURL 与 fetch 由它构造，store 不注入契约类。
3. 包里只有 `session-mode` 一个 `@ApiGroup`，没有第二套 wire 实现。

## 六、取舍

1. **并存两套（RemoteGroup 保留给 UI）**：否掉——同一服务两个真相，消费方要猜哪套是权威。
2. **动作式路径（`/sessions/{id}/mode/select`）**：否掉——动作不是资源，方法语义由 `PUT` / `PATCH` / `POST` 表达。
3. **在 store 里直接 `apiClient(...)`**：否掉——baseURL 与 fetch 的装配要在装配面可 `configure`，行是那一层的接缝。
4. **改 `SessionMode` 能力契约**：否掉——扩展层红线：不新增契约，只做 wire 映射。

## 七、不做与已知债

1. 不新增认证 / 授权策略：沿用 `/api` 前缀的准入。
2. 不动「上游宿主挂 remote 组」的通用判据，只把 session-mode 那半换成本组的 REST 断言。
