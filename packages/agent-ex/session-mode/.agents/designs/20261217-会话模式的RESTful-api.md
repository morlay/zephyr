# 会话模式的 RESTful API（`@morlay/session-mode`）

状态：已实现——REST 契约（`@ApiGroup("session-mode", "v1")`）、宿主实现行（`onInit` 里 `ApiRouter.attach`）、浏览器调用面（`SessionModeApi` + `SessionModeStore`）与框架 / dsh bundle 的 `provideApiGroups()` 装配点均已落盘，判据见 `src/__tests__/session-mode-api.spec.ts` / `endpoint-wiring.spec.ts` / `ui/__tests__/session-mode-store-api.spec.ts`
范围：session-mode 的 wire 面：`@ApiGroup` 契约、宿主实现行、浏览器调用面与框架 / dsh bundle 的装配点。
非目标：不改 `SessionMode` 能力契约（`src/contract/session-mode.contract.ts`）的成员语义；不改模式本体（配置、工具分组、投影）；不改 `dsh-bundle` 的分层边界。
关联：[api-group 与 openapi](../../../../zephyr/zephyr-app/.agents/designs/20261217-api-group与openapi.md) · [会话模式的面板与流程](./20261116-会话模式的面板与流程.md)。

## 一、决定

1. **整个 session-mode 的 wire 面迁到 `@ApiGroup("session-mode", "v1")`**（基路径 `/api/session-mode/v1`）：10 个操作全部按 RESTful 资源建模；删掉 `sessionMode` RemoteGroup（`@RemoteGroup` 声明、`ui/session-mode.endpoint.client.ts`）。理由：RPC 动作名（`select` / `saveAsDefault` / `removeMode`）没有资源与 HTTP 方法语义。
2. **REST 是唯一 wire 面**：浏览器 UI 改走 `apiClient`（同源 baseURL），不并存两套实现。
3. **资源映射**：

| 现在的 Remote 方法                | RESTful 端点                                 | 语义                                                                      |
| --------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| `roster()`                        | `GET /modes`                                 | 模式清单 `{ default, modes }`                                             |
| `saveAs({sessionId,code,name?})`  | `POST /modes`                                | 以某会话当前生效配置另存为新模式 → 201 + `Location` + `{ id }`            |
| `removeMode({sessionId})`         | `DELETE /modes/{modeId}?sessionId=…`         | 删除另存模式 → 200 `{ mode }`（会话回落模式）；不可删 → 409               |
| `catalog()`                       | `GET /catalog`                               | 工具 / 技能候选 `{ tools, skills }`                                       |
| `active({sessionId})`             | `GET /sessions/{sessionId}/mode`             | 会话生效态；会话不存在 → 404                                              |
| `select({sessionId,mode})`        | `PUT /sessions/{sessionId}/mode`             | 切换模式，体 `{ mode }` → 200 `{ mode }`；已有 turn → 409；未知模式 → 404 |
| `patch({sessionId,patch})`        | `PATCH /sessions/{sessionId}/mode/overrides` | 字段级覆盖（`null` 清字段）→ 200 生效态                                   |
| `applyConfig({sessionId,config})` | `PUT /sessions/{sessionId}/mode/overrides`   | 整份覆盖替换（体 `ModeConfig`）→ 200 生效态                               |
| `saveConfig({sessionId,config})`  | `PUT /sessions/{sessionId}/mode/defaults`    | 把草稿写回该模式默认（体 `ModeConfig`）→ 200 生效态                       |
| `saveAsDefault({sessionId})`      | `POST /sessions/{sessionId}/mode/defaults`   | 把当前会话覆盖提升为模式默认（无体）→ 200 生效态                          |

4. **错误映射**：会话不存在 → 404 `SessionNotFound`；模式不存在 → 404 `ModeNotFound`；已有 turn 不可切 → 409 `SessionModeNotEditable`；不可删模式 → 409 `ModeNotDeletable`。类型与形状仍在 `src/contract/session-mode-shapes.ts`（`./endpoint` 转出）。
5. **契约与实现仍在原文件与出口**：契约 `src/endpoint/session-mode.endpoint.ts`（类名 `SessionModeEndpoint`，换 `@ApiGroup` / `@ApiRoute`）；宿主实现 `src/server/session-mode.endpoint.ts`（`SessionModeEndpointDefault`，`onInit` 里 `inject(ApiRouter).attach(...)`）；`./endpoint` 与 `./server` 出口不改名。
6. **浏览器调用面是一条行**：`ui/session-mode.api.ts` 的 `SessionModeApi`（由 `provideSessionModeUi()` 装上）构造 `apiClient(SessionModeEndpoint, { baseURL, fetch? })`；baseURL 取 `ClientConnection` 的 `generation.getSnapshot().host.home`（浏览器即页面 origin），fetch 可用 `configure` 注入。`SessionModeStore` 改为注入它。
7. **装配**：`provideFrameworkHost()` 增加 `provideApiGroups()`；`dsh-bundle/dsh-session-mode-profile` 的 `providers()` 增加 `provideApiGroups()`。headless 仍用 `provideSessionMode(without(SessionModeEndpointDefault))` 剔掉 REST 端点行。

## 二、现状事实

1. wire 面是 `sessionMode` RemoteGroup 的 10 个 RPC 方法：契约 `src/endpoint/session-mode.endpoint.ts`、宿主 `src/server/session-mode.endpoint.ts`、浏览器 `ui/session-mode.endpoint.client.ts` + `ui/session-mode.store.ts`。
2. 宿主装配：`provideSessionMode()`（包根，含 `SessionModeEndpointDefault`）；`apps/zephyr-custom` 经 `provideFrameworkHost()`；dsh bundle 经 `provideRemoteGroups()` + `provideSessionMode()`。
3. api-group 载体在 `@morlay/zephyr-app`：`ApiRouter` 契约、`provideApiGroups()` 装配行、`apiClient`（`@morlay/zephyr-app/api`）；`/api` 前缀内未命中交上游。
4. 跨包引用：`packages/dsh-bundle/dsh-session-mode-profile`（`dsh-bundle.ts` / `dsh-bundle.client.ts` / `remote-on-host.spec.ts`）、`apps/zephyr-custom/src/client/client.provide.ts` 与 `src/zephyr.provide.ts`。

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
4. **`SessionModeStore`** 只调 `SessionModeApi` 的方法，不再注入契约类。

## 四、行为与边界

1. 切换（`PUT /sessions/{sessionId}/mode`）成功 200 `{ mode }`；已有 turn 的会话拒绝 → 409；未知模式 → 404；会话不在场 → 404。
2. `DELETE /modes/{modeId}?sessionId=…` 删除后返回 200 `{ mode }`（会话回落模式）；非「另存为」出来的模式 → 409。
3. 写面失败沿用统一错误体 `{ code, msg, errors[] }`，`apiClient` 抛 `ResponseError`；UI 的失败文案沿用 `ui/locales.ts`。
4. `GET /api/session-mode/v1/openapi.json` 随组可用（载体现算），同 `/api` 准入。
5. 未装 `provideApiGroups()` 时 `/api/session-mode/v1/*` 交回上游 404（与不装该行时一致）。
6. headless 装配（`without(SessionModeEndpointDefault)`）不挂 REST 路由，其它行照常。

## 五、验收判据

1. REST 契约与实现（真实 HTTP：`provideWeb` + `provideConnection` + `provideApiGroups` + `provideSessionMode`）：10 条路由的状态码与形状、404 / 409 映射、`openapi.json`：`packages/agent-ex/session-mode/src/__tests__/session-mode-api.spec.ts`。
2. 浏览器 store 走 `SessionModeApi`（注入假 fetch）：切换成功清缓存、失败抛 `ResponseError`、其它读写面形状不变：`ui/__tests__/session-mode-panel.spec.dom.tsx`、`ui/__tests__/session-mode-seat.spec.dom.tsx`。
3. 旧组无残留：`rg -n 'SessionModeEndpointClient|@RemoteGroup' packages/agent-ex/session-mode packages/dsh-bundle/dsh-session-mode-profile` 在 session-mode 相关命中为 0（`zephyr-app` 的用例字符串夹具可留）。
4. 回归：`pnpm exec vitest run packages/agent-ex packages/dsh-bundle packages/zephyr/zephyr-app apps/zephyr-custom` 全绿；`just lint`、`just audit` 全绿。

## 六、取舍

1. **并存两套（RemoteGroup 保留给 UI）**：否掉——同一服务两个真相，消费方要猜哪套是权威。
2. **动作式路径（`/sessions/{id}/mode/select`）**：否掉——动作不是资源，方法语义由 `PUT` / `PATCH` / `POST` 表达。
3. **在 store 里直接 `apiClient(...)`**：否掉——baseURL 与 fetch 的装配要在装配面可 `configure`，行是那一层的接缝。
4. **改 `SessionMode` 能力契约**：否掉——扩展层红线：不新增契约，只做 wire 映射。

## 七、不做与已知债

1. 不新增认证 / 授权策略：沿用 `/api` 前缀的准入。
2. 不改 `remote-on-host.spec.ts` 里关于「上游宿主挂 remote 组」的通用判据，只把 session-mode 的那半换成本组的 REST 断言。
