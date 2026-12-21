# connection 的 /api 前缀：前缀与准入归我们，wire 载体归上游

状态：已实现——`/api` 前缀（含信任围栏与准入）由 `ConnectionDefault` 挂；`/api` 上的 rpc 分派与 `/api/remote.mux` 的 upgrade 分别归上游 `api-gateway` 与自研 `MuxServer`。
上行：[框架层](../../../.agents/designs/20261113-框架层.md)
关联：[宿主装配面](./20261022-宿主装配面.md) · [api-group 与 openapi](./20261217-api-group与openapi.md) · [ADR 不 fork 上游前端组件只做插槽扩展](../../../../agent-ex/.agents/adrs/20261001-不fork上游前端组件只做插槽扩展.md)

## 背景与问题

`/api` 的前缀与准入要是我们的，wire 分派仍归上游与自研 `MuxServer`。约束：不改上游 `dsh-client-connection` 与 `dsh-api-gateway` 的语义，只加适配行。范围：`packages/zephyr/zephyr-app/src/connection.service.ts`（`ConnectionDefault`）、`src/{api-gateway,mux-server,remote-handlers,wire-dispatch}.service.ts`、`src/ui/connection.service.ts`。非目标：认证的实现（上游 `browser-auth`）、`connection` 服务本身的语义、帧协议的字节层。

## 现状事实

1. **前缀常量**：`API_PREFIX = "/api"`（`connection.service.ts`），与上游 `createSharedFetchHandler(API_PATH)` 的 `API_PATH` 同值。
2. **挂载链**：`mountFetchRoutes` 注册一条 prefix；handler 先 `connection.admit(...)`（401 → 401、403 → 403，只写状态码与一行文本、不进分派），再 `bridgeFetch`：node 请求 → `Request`（`duplex: "half"`，体已缓冲）→ `face.fetch(request, peer)` → 写回状态与头；单条失败只记 error 并回 500。
3. **`admitLocalPeer(instance, logger)`**：用 `Object.defineProperty` 在实例上 shadow `admit`（原型方法），`WeakSet` 保证幂等；上游缺 `admit` / `browserPeer` 时留一条 warn。
4. **`shareRpcChannels(instance, logger)`**：把 `rpc` 定义成自有属性（原型 getter 每次读都给新对象），`intercept("/api", …)` 变成往清单里登记。
5. **`ApiGatewayDefault`**：用依赖表交 `connection` / `typert` / `remoteAccess` / `webServer`（`remoteAccess` 是 `inject.optional`，缺值就不交那个键；`webServer` 交的是一个只有空 `registerUpgrade` 的面）；`mount` 之后 `dispatchFaceOf(mounted)` 把上游实例交给装配器，`WireDispatchDefault` 行按运行期形状取它私有的 `dispatchRpc`（契约 `WireDispatch`），供 `MuxServer` 使用。
6. **`MuxServer`**：是 `/api/remote.mux` 的宿主半；协议（心跳、`permessage-deflate`、uplink 窗口、帧协议、peer 绑定）用上游 `RemoteStreamMuxServer`，只把分派点换成「自研路由表的流式端点 → 上游 `wireStream.open`」。
7. **`RemoteHandlersDefault`**：自研 `@RemoteGroup` 的 unary 端点挂到上游共享 `/api` 通道（`handlers.has(endpoint)` 认领；`registerStream` 的端点不放行，它们的入口在 mux 上）；入口与表同生共死，在本行 `onInit` 里挂到 `Connection` 的共享通道上。
8. **浏览器半 `ClientConnectionDefault`**：自己实现（同源 HTTP + WebSocket，`rpc.open` 走 fetch）；契约在 `src/contract/_internal/client-connection.ts` 的 `generation: { getSnapshot, subscribe }`。

## 设计与边界

1. **wire 载体归上游**：帧协议、分派、事件流、答复、附件、错误 details 都归上游，`ApiGatewayDefault` 就是上游 `api/gateway` 的适配行。理由：自研载体每遇一个「不是 Remote 方法」的端点就得补一次。
2. **`/api` 前缀由 `ConnectionDefault` 自己挂**：`register({ kind: "prefix", path: "/api" })`，请求交给 `connection.createSharedFetchHandler("/api")`。理由：上游共享分派器只组合路由，不挂 HTTP。
3. **准入调上游自己的 `connection.admit(trustRequestOf(req))`**：`rejection` 只写状态码，否则把它的 `peer` 带进分派。理由：HTTP 的 peer 与 WS 事件流要同一个实例，否则 `$events/result` 会被判成另一个 Peer 的答复。
4. **本机免认证靠 shadow `admit`**：只把 `{ rejection: 401 }` 换成 `{ peer: browserPeer }`。理由：403 是 Host / Origin 信任检查，不是认证；本机部署不设认证。
5. **围栏在 `/api` 前缀 handler 里**、拿 node 的 `req` 组 `ConnectionTrustRequest`。理由：`Request` 构造会丢掉 `origin` / `sec-*` / `host`，围栏挪进 fetch 桥就永远看不见。
6. **共享 rpc 通道可叠加**：`connection.rpc` 换成注册面（`shareRpcChannels`），一条物理拦截器、按注册顺序取第一个命中项。理由：上游一条通道只容一个物理拦截器（第二个直接抛），而 `/api` 上有两个贡献方。
7. **`/api/remote.mux` 的 upgrade 归自研 `MuxServer`**：协议实现是上游 `RemoteStreamMuxServer` 的类，分派点从构造参数注入。理由：两家都挂时先注册先赢，自研路由表的流式端点就永远等不到 open。
8. **请求体整份缓冲后再交给上游 fetch 面**。理由：上游登记的 fetch 路由都是 `buffered`，流式那条走 upgrade。
9. **浏览器半的 `generation` 恒可读**（未连接时给 `{ id: 0, host }` 兜底）。理由：上游 `ClientRemoteService` 的宿主面无条件读它的快照，未连接时一渲染就炸。

```mermaid
flowchart TD
 W[WebServer：routesOf] -->|prefix /api| C[ConnectionDefault：admit → bridgeFetch]
 C -->|peer| G[ApiGatewayDefault：上游共享分派器]
 G --> T[上游 typert 端点]
 G --> R[RemoteHandlersDefault：自研 unary 端点]
 W -->|upgrade /api/remote.mux| M[MuxServer：上游 RemoteStreamMuxServer 的类]
 M --> S[自研 registerStream 的流式端点]
```

1. **`ConnectionDefault`** 拥有：`/api` 前缀的注册与撤销、信任围栏与准入、HTTP ↔ 共享分派器的转交、`admit` 的 401 放行、rpc 共享通道；不拥有：认证实现、帧协议与 rpc 分派；依赖方向：依赖上游 `dsh-client-connection` 的类与契约，反向不成立；接缝：`Connection` 契约与 `/api` 前缀一条。
2. **`ApiGatewayDefault`** 拥有：上游 gateway 的装配面（依赖表）与上游实例的暴露（`dispatchFaceOf`）；不拥有：准入判定与 upgrade 归属；依赖方向：依赖上游 `dsh-api-gateway` / `typert`，不依赖任何业务域；接缝：`WireDispatch` 契约取它的 `dispatchRpc`。
3. **`MuxServer`** 拥有：`/api/remote.mux` 的 upgrade、帧与分派的接线；不拥有：协议字节层；依赖方向：依赖上游 `RemoteStreamMuxServer` 的类与自研路由表；接缝：`registerStream` 的流式端点。
4. **`RemoteHandlersDefault`** 拥有：自研组 unary 端点在上游 `/api` 通道上的认领；不拥有：流式端点与准入；依赖方向：依赖 `Connection` 的共享通道与自研路由表；接缝：`handlers.has(endpoint)` 认领。
5. **`bridgeFetch`** 拥有：请求体缓冲、URL 还原、响应写回；不拥有：路由匹配与准入；依赖方向：由 `ConnectionDefault` 调用，纯流程可单测；接缝：无（纯函数）。

## 接口与契约

1. **`Connection` 契约**：对外只是它；路由记录出现在 `WebServer.routesOf()` 里——`kind: "prefix"`、`path: "/api"` 一条（归我们），`kind: "upgrade"`、`path: "/api/remote.mux"` 一条（归 `MuxServer`，装了它才有）。
2. **不变量**：`/api` 只有一条 prefix；`/api/remote.mux` 只有一条 upgrade（装配面决定所有者）；`onDispose` 撤销自己那一条。
3. **顺序约束**：`shareRpcChannels` 装在上游首次注册 rpc 通道之前（上游对第二个物理拦截器直接抛）。

契约变更：无。

## 行为与边界

1. 正常：`/api/<端点>` 命中上游 exact 路由 → 200；命中 rpc 拦截（上游 typert 端点或自研组）→ 200 的 `server-response`；两者都没有 → 上游回 404。
2. 准入：无凭据的本机页面请求按 `browserPeer` 进分派；Host 不是本机、或 `Origin` / `sec-fetch-site` 表明跨站 → 403。
3. 错误：分派抛错 → 记 `[connection] /api 的 fetch 分派失败`，未发头时才回 500。
4. 取消：`onDispose` 调 `disposeApi`（`webServer.register` 的撤销函数）。
5. 并发：共享通道的清单按注册顺序判命中；同一路径不会被注册两次（上游对第二个物理拦截器直接抛）。

## 验收与验证

1. 不交真 `webServer` 时上游不注册 `/api/remote.mux`。
2. `admit` 的 401 放行、403 与已认证凭据原样返回、缺面只 warn。
3. `/api` 的 HTTP 请求先过 Host / Origin 信任围栏（跨站 Origin 回 403）。
4. `$events/result` 走上游 wire 分派（不是 Remote 方法）。
5. 自研组的 unary 端点在上游通道上认领到。
6. 装配面不装 `MuxServer` 时 dev 的换树行照样装得上。

## 取舍

1. **继续自己实现 wire 载体**：否掉——上游那份已覆盖帧协议、事件流、答复与附件，自研每遇一个非 Remote 端点就要补一次。
2. **把真 `webServer` 交给上游 gateway**：否掉——它会自己注册同一条 upgrade，与自研 `MuxServer` 抢分派点（先注册先赢），流式端点因此没有 wire 入口。
3. **在 fetch 桥里做准入**：否掉——`Request` 构造过滤 forbidden header（`origin` / `sec-*` / `host`），围栏只能落在 node 的 `req` 上。
4. **删掉自研 `MuxServer`**：否掉——自研路由表的流式端点要靠它接分派。

## 风险、已知限制与未决问题

1. **不删上游 `RemoteStreamMuxServer` 的依赖**：协议实现用上游的类是本设计的核心，删掉等于重写一份。
2. **不实现认证**：缺认证那一档由 `admit` 的 shadow 放行。
3. **`admit` 的 shadow 依赖上游实现事实**：上游「`admitConnection` / `requestRejection` 都经 `this.admit`」；上游若改成各自直判，放行就只覆盖一部分入口——与上游同步时核对。
4. **`WireDispatchDefault` 转发的是上游私有方法 `dispatchRpc`**：上游改名或改签名时，这条转发会在装配期抛（`onInit` 里 fail loud），不会静默。
