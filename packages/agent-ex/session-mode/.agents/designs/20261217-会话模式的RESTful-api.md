# 会话模式的 RESTful API（`@morlay/session-mode`）

状态：已实现——session-mode 的 wire 面是 `@ApiGroup("session-mode", "v1")` 的十条 REST 路由。
上行：[扩展层](../../../.agents/designs/20261113-扩展层.md)
关联：[api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md) · [preset 平面与模式收口](./20260928-preset平面与模式收口.md) · [会话模式的面板与流程](./20261116-会话模式的面板与流程.md)

## 背景与问题

会话模式的 wire 面是 `@ApiGroup("session-mode", "v1")` 的十条 REST 路由（基路径 `/api/session-mode/v1`）；资源、方法与错误码要一次定清，浏览器 UI 只有 `apiClient` 一条调用面。约束：REST 声明层、载体、openapi 与 `apiClient` 的通用条文归框架层（见 [api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md)）。范围：session-mode 的 wire 面——`@ApiGroup` 契约、宿主实现行、浏览器调用面。非目标：不改 `SessionMode` 能力契约（`src/contract/session-mode.contract.ts`）的成员语义；不改模式本体（配置、工具分组、投影）；不改 `dsh-bundle` 的分层边界。

## 现状事实

1. **三份落点**：契约 `src/endpoint/session-mode.endpoint.ts`（`SessionModeEndpoint`，`@ApiGroup("session-mode", "v1")` 与十个 `@ApiRoute`）、宿主实现 `src/server/session-mode.endpoint.ts`（`SessionModeEndpointDefault`）、浏览器调用面 `src/ui/session-mode.api.ts`（`SessionModeApi`）与 `src/ui/session-mode.store.ts`（`SessionModeStore`）；两端形状在 `src/contract/session-mode-shapes.ts`（经 `./endpoint` 转出）。
2. **装配**：宿主半 `provideSessionMode()`（包根，含 `SessionModeEndpointDefault`）要配 `provideApiGroups()`；headless 用 `provideSessionMode(without(SessionModeEndpointDefault))` 剔掉端点行；浏览器半 `provideSessionModeUi()`。装不装与装配点归装配层（见[装配层的边界原文](../../../../../apps/.agents/designs/20261113-装配层.md)）。
3. **载体**：api-group 载体在 `@morlay/zephyr-app`——`ApiRouter` 契约、`provideApiGroups()` 装配行、`apiClient`；`/api` 前缀内未命中交上游，见 [api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md) 与 [connection 的 /api 前缀](../../../../zephyr/zephyr-app/.agents/designs/20261109-connection的api前缀.md)。

## 设计与边界

1. **wire 面是 `@ApiGroup("session-mode", "v1")`**（基路径 `/api/session-mode/v1`）：10 个操作全部按 RESTful 资源建模。理由：动作名（`select` / `saveAsDefault` / `removeMode`）没有资源与 HTTP 方法语义，改由 `DELETE` / `PUT` / `PATCH` 表达谁在改哪份资源。
2. **本组不并存第二套 wire 实现**：浏览器 UI 只经 `SessionModeApi`（`apiClient`）调这十条路由。理由：同一服务两个真相，消费方要猜哪套是权威；通用条文（REST 唯一 wire 面、`apiClient` 的构造、openapi 随组、未命中交回上游 404、错误体、不新增鉴权）归[api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md)。
3. **错误映射**：会话不存在 → 404 `SessionNotFound`；模式不存在 → 404 `ModeNotFound`；已有 turn 不可切 → 409 `SessionModeNotEditable`；不可删模式 → 409 `ModeNotDeletable`。理由：四类失败各给一个稳定错误码，调用方按码分派。
4. **浏览器调用面是一条行**：`SessionModeApi`（由 `provideSessionModeUi()` 装上）构造 `apiClient(SessionModeEndpoint, { baseURL, fetch? })`；baseURL 取 `ClientConnection` 的 `generation.getSnapshot().host.home`（浏览器即页面 origin），fetch 可用 `configure` 注入；`SessionModeStore` 注入它。理由：baseURL 与 fetch 的装配要在装配面可 `configure`，行是那一层的接缝。
5. **装配**：宿主半要配载体行 `provideApiGroups()`；headless 用 `provideSessionMode(without(SessionModeEndpointDefault))` 剔掉 REST 端点行。理由：端点行在 `onInit` 里把十条路由挂到 `ApiRouter`，没有载体行装配期就报「没有提供者」。

```mermaid
flowchart LR
  S[SessionModeStore] --> A["SessionModeApi：apiClient(SessionModeEndpoint)"]
  A -->|fetch /api/session-mode/v1| C["ConnectionDefault：/api 前缀 + admit"]
  C --> R["ApiRouter：路由表 + 每组 openapi.json"]
  R --> E["SessionModeEndpointDefault：契约实现行"]
  E --> M["SessionMode 服务（能力契约）"]
```

1. **契约**（`@ApiGroup` + `@ApiRoute`）拥有：路径、方法、参数与 body、成功状态码、错误类；不拥有：业务语义；依赖方向：只依赖 `@morlay/zephyr-app/api` 的声明层，实现行与浏览器调用面读它；接缝：`SessionModeEndpoint` 契约。
2. **实现行**（`SessionModeEndpointDefault`）拥有：把 `SessionMode` 服务的结果 / 失败翻成 `ApiResult` / `StatusError`，并在 `onInit` 里 `router.attach`；不拥有：wire 匹配与准入；依赖方向：`ApiRouter` ← 本行，调 `SessionMode`；接缝：`ApiRouter.attach`。
3. **`SessionModeApi`** 拥有：baseURL / fetch 的装配与 `apiClient` 实例；不拥有：缓存与刷新策略（在 `SessionModeStore`）；依赖方向：依赖契约 `SessionModeEndpoint` 与 `apiClient`，被 `SessionModeStore` 注入；接缝：`apiClient(SessionModeEndpoint, { baseURL, fetch? })`。
4. **`SessionModeStore`** 只调 `SessionModeApi` 的方法，不直接注入契约类；不拥有：wire 形状；依赖方向：`SessionModeStore` → `SessionModeApi`；接缝：`SessionModeApi` 的方法。

## 接口与契约

1. **资源映射**：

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

2. **请求体**：`createMode` 收 `SessionModeCreateBody`（`{ sessionId, code, name? }`），`selectMode` 收 `{ mode }`，`patchOverrides` 收 `SessionModePatch`（字段值 `null` 即清掉该字段的会话覆盖），`applyConfig` / `saveConfig` 收整份 `ModeConfig`，`saveAsDefault` 无体。
3. **错误与形状**：四类错误码见决定 3；类型与形状在 `src/contract/session-mode-shapes.ts`（`./endpoint` 转出）。
4. **位置**：契约 `src/endpoint/session-mode.endpoint.ts`（`SessionModeEndpoint`）；宿主实现 `src/server/session-mode.endpoint.ts`（`SessionModeEndpointDefault`，`onInit` 里 `inject(ApiRouter).attach(...)`）。

契约变更：无

## 行为与边界

1. 切换（`PUT /sessions/{sessionId}/mode`）成功 200 `{ mode }`；已有 turn 的会话拒绝 → 409；未知模式 → 404；会话不在场 → 404。
2. `DELETE /modes/{modeId}?sessionId=…` 删除后返回 200 `{ mode }`（会话回落模式）；非「另存为」出来的模式 → 409。
3. 写面失败沿用框架层的统一错误体与 `ResponseError`（见[api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md)）；UI 的失败文案沿用 `ui/locales.ts`。
4. headless 装配（`without(SessionModeEndpointDefault)`）不挂 REST 路由，其它行照常。

## 验收与验证

1. REST 契约与实现一致：经 `apiClient` 打出的同一请求按资源映射得到状态码、资源形状与错误码。
2. 浏览器调用只走 `SessionModeApi`：baseURL 与 fetch 由它构造，store 不注入契约类。
3. 包里只有 `session-mode` 一个 `@ApiGroup`，没有第二套 wire 实现。

## 取舍

1. **并存两套（RemoteGroup 保留给 UI）**：否掉——同一服务两个真相，消费方要猜哪套是权威。
2. **动作式路径（`/sessions/{id}/mode/select`）**：否掉——动作不是资源，方法语义由 `PUT` / `PATCH` / `POST` 表达。
3. **在 store 里直接 `apiClient(...)`**：否掉——baseURL 与 fetch 的装配要在装配面可 `configure`，行是那一层的接缝。
4. **改 `SessionMode` 能力契约**：否掉——扩展层红线：不新增契约，只做 wire 映射。

## 风险、已知限制与未决问题

1. **不新增认证 / 授权策略**：沿用 `/api` 前缀的准入（见[connection 的 /api 前缀](../../../../zephyr/zephyr-app/.agents/designs/20261109-connection的api前缀.md)）。
2. **未决问题**：无。
