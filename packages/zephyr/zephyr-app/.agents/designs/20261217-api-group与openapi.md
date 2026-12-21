# api-group 与 openapi

状态：已实现——声明层、载体、openapi.json、出站发送器与浏览器 `apiClient` 均落盘并有判据。
上行：[框架层](../../../.agents/designs/20261113-框架层.md)
关联：[connection 的 /api 前缀](./20261109-connection的api前缀.md) · [remote 组的一个声明面与一个消费入口](./20261206-remote组的一个声明面与一个消费入口.md) · [宿主装配面](./20261022-宿主装配面.md)

## 背景与问题

REST 面要有声明层、载体、openapi 导出与浏览器 `apiClient` 一套，不再靠各域手写。约束：不改现有 `@RemoteGroup` 声明面与 `src/endpoint/` 的生成物；不改上游 `dsh-api-gateway` / `dsh-client-connection`。范围：zephyr-app 新增的 REST API 面：声明层（`@ApiGroup` / `@ApiRoute` / `Param` / `Content` / `StatusError` / `ApiResult`）、载体（`ApiRouter` 与 `/api` 前缀内的分派）、openapi.json 导出、出站发送器（callbacks / webhooks）、浏览器 `apiClient`。非目标：不覆盖 links / multipart / `Encoding` / `Parameter.content` / 一个位置多 content-type / `x-*`。

## 现状事实

1. **`/api` 前缀与准入归 `ConnectionDefault`**：挂载链与准入见[connection 的 /api 前缀](./20261109-connection的api前缀.md)；本设计只在它上面加一个可选接缝。定位：`src/connection.service.ts`。
2. **上游共享分派器只认三种方法**：exact fetch 路由（方法集仅 `GET | HEAD | POST`）→ rpc 拦截器（只 `POST`，`matches(endpoint)` 认领）→ 404。定位：`vendor/deepseek-harness/packages/client/connection/src/rpc-host.ts` 的 `createSharedFetchHandler`。
3. **`bridgeFetch` 整份缓冲响应**（`response.arrayBuffer()` 后 `res.end`）：SSE 走不了它，api-group 的命中路由要自己的流式写回。定位：`src/connection.service.ts`。
4. **`WebServer.dispatch` 按注册顺序取第一个命中**（exact 相等或 prefix 起点相等），不做最长前缀。定位：`src/web-server.service.ts`。
5. **仓内无 openapi / ApiGroup 代码**；**zod 4.6.6 自带 JSON Schema 导出**：`z.toJSONSchema`、`z.globalRegistry` / `z.registry`；`packages/zephyr/zephyr-app/package.json` 已引 `zod: catalog:`。

## 设计与边界

1. **另起一套，与 `@RemoteGroup` 并存**：新声明层用 `@ApiGroup(group, version, options)` / `@ApiRoute(options)` / `@ApiMiddleware`，与 `@RemoteGroup` 不共用装饰器与路由表；基路径 `/api/{group}/{version}`，group 名与 version 显式写在 `@ApiGroup` 上。理由：两套的 wire 形态（REST 资源 vs `<ns>/<method>` RPC）不同，靠基路径隔离。
2. **从 spike 移植**：移植声明层、载体、openapi 导出与浏览器 `apiClient`（去掉 hono、静态挂载点与 tooling）。理由：声明形态与 OpenAPI 3.1 的对齐已在 spike 定过一轮，重写只会走样。
3. **schema 用 zod**：契约里的 schema 是 zod schema；OpenAPI 导出用 `z.toJSONSchema`（Draft 2020-12），带 `id` 的命名 schema 用 `z.globalRegistry` 提升到 `components.schemas` 并重写 `$ref`。理由：本仓已有 zod，`toJSONSchema` 内置。
4. **载体挂两个宿主形态的接缝**：自装形态（`apps/zephyr-custom`，有 `ConnectionDefault` 行）在 `ConnectionDefault` 的 `/api` 前缀 handler 里、`admit` 之后先问可选的 `ApiRouter`：命中已注册的 api-group 路由（或 `openapi.json`）就本地结算并流式写回，未命中原样交上游 shared handler（挂载链与准入见[connection 的 /api 前缀](./20261109-connection的api前缀.md)）。dsh 宿主形态（dsh 容器 / dsh bundle，没有 `ConnectionDefault` 行）的 `/api` 前缀是上游 `client-connection` 的 `apply` 挂的（`auth: 'required'`），它的 handler 只 `webCtx.waterfall('connection/request', req, res, next)`；`ApiRouterDefault` 在 `onInit` 里监听这个 waterfall：**先按路径判认领（`claims(pathname)`）再决定读不读体**，认领就造 `Request` → `handle` → 流式写回，未命中直接 `await next()` 放行（不先读 `req` 的 body，上游 bridge 还要从同一个 `req` 读体）。两处共用 `src/api/node-bridge.ts` 的 node 请求 / 响应桥。理由：REST 需要 PUT/DELETE/PATCH 与路径参数，上游 exact 路由（只 GET/HEAD/POST、整路径精确）装不下；dsh 形态没有我们的 `ConnectionDefault`，上游专为此留的 `connection/request` waterfall 是唯一接缝。
5. **每个组一份 `openapi.json`**：`GET /api/{group}/{version}/openapi.json`，运行时由该组已挂载的契约现算，`paths` 的键带 `/api/{group}/{version}` 前缀，与业务路由同一准入；不做汇总文档。理由：多 bundle 装配下组会晚到，静态产物覆盖不全。
6. **callbacks 做到运行时发送器**：`@ApiRoute({ callbacks: { <name>: { expression, method, summary?, body?, output?, errors? } } })`；carrier 解析输入后按 expression 从这次请求解出目标 URL，把 `callbacks.<name>(body, { signal? })` 作为 handler 的第二参数；解不出目标就抛错，不静默。理由：callbacks 的目标地址属于这次请求（expression 就是 OpenAPI callbacks 的 PathItem 键）。
7. **webhooks 做到声明、导出与发送器**：`@ApiGroup(..., { webhooks: { <name>: { method, summary?, body?, output?, errors? } } })` 导出为顶层 `webhooks`；运行时 `apiWebhooks(Contract).<name>(targetUrl, body, { signal? })`，目标由调用方给，不建注册表。callbacks 与 webhooks 共用同一个出站发送器（一次 fetch、按声明 body / response schema 校验）。理由：目标地址属于调用方，注册表没有当前消费者。
8. **浏览器 client 是纯函数**：`apiClient(Contract, { baseURL, fetch?, headers? })`，按声明拼 URL、序列化参数、按 output 形态解码，非 2xx 抛 `ResponseError`；不建 Cordis 行。理由：宿主与浏览器都只是 `fetch` 的调用方，不需要容器。
9. **装配行 `provideApiGroups()`**：装 `ApiRouterDefault`（路由表 + openapi 现算）；`ConnectionDefault` 以 `inject.optional(ApiRouter)` 读它。理由：没装这一行的装配行为与今天一致。

```mermaid
flowchart TD
 C[ConnectionDefault：/api 前缀 + admit] -->|命中| R[ApiRouterDefault：路由表 + 现算 openapi.json]
 C -->|未命中| U[上游 shared handler：exact → rpc → 404]
 R --> K[契约声明层：@ApiGroup / @ApiRoute / Param / Content / StatusError]
 R --> S[出站发送器：callbacks / webhooks]
 R --> O[openApiDocumentOf：zod → OpenAPI 3.1]
 B[apiClient：浏览器纯函数] --> K
```

1. **声明层**（`src/api/` 的 `api-annotation.ts` / `api-meta.ts` / `api-group.ts`）拥有：装饰器与工厂产出的元数据（`ApiGroupMeta` / `ApiRouteMeta` / `ApiParamMeta` / `ApiBodyMeta` / `ApiCallbackMeta` / `ApiWebhookMeta`）、编译期签名守卫、装配期校验；不拥有：运行时解析与文档格式；依赖方向：浏览器与宿主共用（不引 node 面），不依赖载体；接缝：装饰器与元数据类型。
2. **`ApiRouter`**（契约，`src/api/api-router.ts`）拥有：`attach(contract, provider, middleware?)`、`handle(request): Promise<Response | undefined>`、`openApiOf(group, version)`；不拥有：准入、`/api` 前缀与写回 node 响应；依赖方向：`ConnectionDefault` 与 `ApiRouterDefault` 都依赖它；接缝：`ApiRouter` 契约。
3. **`ApiRouterDefault`**（`src/api/api-router.service.ts`）拥有：路由匹配（路径模板 `{name}`）、输入解析（path / query / header / cookie / body，严格类型、补默认值）、middleware 顺序执行、错误转统一 `ErrorResponse`、响应编码含 SSE、`openapi.json` 路由；`onInit` / `onDispose` 维护 `connection/request` waterfall 监听器（dsh 宿主形态），`claims(pathname)` 判认领；不拥有：准入与 `/api` 前缀；依赖方向：依赖声明层、`Connection` / `WebServer` 与上游 `client-connection` 的 waterfall；接缝：node 请求 / 响应桥在 `src/api/node-bridge.ts`（`nodeRequestOf` / `writeRouterResponse`），由它与 `ConnectionDefault` 共用。
4. **`ConnectionDefault`** 拥有：`/api` 前缀与准入；本设计只加一处——`admit` 之后 `inject.optional(ApiRouter)?.handle(request)`，命中时把 `Response` 流式写回（逐 chunk `res.write`，SSE 不缓冲），未命中走 `bridgeFetch`；不拥有：api-group 的路由表与响应编码；依赖方向：`ConnectionDefault` → `ApiRouter`（可选依赖）；接缝：`ApiRouter.handle`。
5. **openapi 导出**（`src/api/openapi.ts`）拥有：纯函数 `openApiDocumentOf(contracts, options)`，运行时按组取契约现算，也可单独导入做工具链；不拥有：HTTP 挂载（归 `ApiRouterDefault` 的 `openapi.json` 路由）；依赖方向：依赖声明层的元数据与 zod，不依赖载体；接缝：`@morlay/zephyr-app/api/openapi` 出口。
6. **出站发送器**（`src/api/outbound.ts`）拥有：expression 解析（`{$request.body#/x}` / `{$request.query#/x}` / `{$request.header#/x}` / `{$request.path#/x}`）、一次 fetch、请求体与响应按 schema 校验；不拥有：重试、签名、目标注册表；依赖方向：只依赖声明层元数据与 `fetch`；接缝：`callbacks.<name>` 与 `apiWebhooks(Contract)`。
7. **`apiClient`**（`src/api/client.ts`）拥有：URL 拼接与参数序列化（与载体共用同一套规则）、响应解码、`ResponseError`；不拥有：认证与重试；依赖方向：只依赖声明层元数据与 `fetch`，不建 Cordis 行；接缝：`apiClient(Contract, { baseURL, fetch?, headers? })`。

## 接口与契约

1. **声明层与载体的导出**：

```ts
@ApiGroup(group: string, version: string, options?: { summary?, description?, info?, tags?, servers?, security?, middleware?, webhooks? })
@ApiRoute<...>({ method, path, summary?, description?, tags?, deprecated?, security?, externalDocs?, input?, output, errors?, callbacks? })
Param.Path / Param.Query(.Optional) / Param.Header(.Optional) / Param.Cookie(.Optional)
Content.Json / Content.Text / Content.Bytes / Content.Sse / Content.Empty
ApiResult + ok(body, opts?) / stream(frames, opts?) / noContent(opts?)
ApiRouter: attach(contract, provider, middlewareInstances?) · handle(request) · openApiOf(group, version)
apiClient(Contract, { baseURL, fetch?, headers? })
apiWebhooks(Contract).<name>(targetUrl, body, { signal? })
GET /api/{group}/{version}/openapi.json
```

2. **出口**：`@morlay/zephyr-app/api`（声明层 + 载体契约 + 纯函数）、`@morlay/zephyr-app/api/client`（`apiClient` / `ResponseError`）、`@morlay/zephyr-app/api/openapi`（`openApiDocumentOf`）。
3. **装配行**：`provideApiGroups()` 从包根出（与其它 `provideXxx` 同处），返回装 `ApiRouterDefault` 的 provider 清单。

契约变更：无。

## 行为与边界

1. 命中顺序：`/api` 前缀内先问 api-group 路由（含 `openapi.json`），未命中返回 `undefined` 交上游 shared handler——上游 exact 与 rpc 的认领结果不变。
2. 方法不符：路径命中某路由但方法不在其中 → 405（带 `Allow`）；路径不在任何组下 → 交上游。
3. 参数解析严格：wire 是字符串，整数只收 `^-?\d+$`、布尔只收 `true` / `false`；不合格 → 400 统一 `ErrorResponse`，带 `location` 与 `pointer`；解析后按 schema 补默认值。
4. 响应编码：JSON（先按 schema 校验，不补默认值）/ text / bytes / `Empty`（204）/ SSE（`text/event-stream`，逐帧 `data: <JSON>`，心跳注释帧，取消即 `return()` 迭代器）；写回逐 chunk 流式，且 `text/event-stream` 不进 WebServer 的 gzip 包装（带 `accept-encoding: gzip` 的客户端也逐帧读到）。
5. 错误：`StatusError` 子类按 `status` / `code` / `description` 转统一 `ErrorResponse`；意外错误 500 + `INTERNAL_ERROR`（不给堆栈）。
6. callbacks：carrier 在 handler 前按 expression 从已解析输入取目标 URL，交给 handler 的第二参数；expression 缺失或取不到 → 调用该 sender 时抛 500 `StatusError`。
7. 出站发送器：一次 fetch，request body 按 input schema 校验、响应按 output schema 校验；非 2xx 抛错并带 status。
8. 装配期失败：`method + path` 重复、同组 `operationId` 重复、路径模板变量与 `Param.Path` 的名字对不上、`errors` 元素不是 `StatusError` 子类、保留路径 `/api/{group}/{version}/openapi.json` 被业务路由占用 → `attach` 立即抛，不留半提交路由。
9. 生命周期：`attach` 返回注销函数；实现行 dispose 时注销自己的路由。openapi.json 现算，晚到的组立刻可见。
10. 双宿主形态：自装形态经 `ConnectionDefault` 的 `/api` 前缀 handler 分派；dsh 宿主形态经上游 `client-connection` 的 `connection/request` waterfall 分派（`ApiRouterDefault.onInit` 注册、`onDispose` 注销）。dsh 形态里上游对 `/api` 只是前缀匹配的网关（不做也不支持 `{param}` 路径参数匹配）：`claims(pathname)` 用完整 pathname（含 `/api` 前缀）判「是否可能归本 router」（`openapiPaths.has(pathname) || matchPath(pathname).length > 0`，不简单 `startsWith('/api/')`——上游自己的 `/api/session.export`、rpc 端点仍归上游）；命中后走 `ApiRouter.handle` 的完整形态匹配（含 `{param}` 解码）并短路写回。准入由宿主 webserver 的 `auth: 'required'`（`webserver/authorize`）完成，监听器里不再调 `admit`；**先判路径再读体**，未命中的请求原样 `next()` 交回上游；命中路径处理抛错时写 500（头未发时）并记日志，不把宿主带崩。

## 验收与验证

1. 声明层守卫（编译期类型守卫与装配期报错）逐条对上。
2. 载体：严格解析、默认值、错误体、middleware 顺序、405、SSE 帧流与取消。
3. openapi.json：字段逐项对上契约、`paths` 带前缀、所有 `$ref` 可从根解析（`components.schemas`）。
4. callbacks / webhooks：导出含 `callbacks` 与顶层 `webhooks`；请求按 expression 派发到目标路由；解不出目标抛错。
5. 兼容上游：`/api` 下上游 exact 与 rpc 认领不变、未命中组路径仍交回上游 404。
6. client：URL 拼接、参数序列化、`ResponseError`、SSE `AsyncIterable`。
7. `just audit` 与 `just lint` 绿。
8. dsh 宿主形态：装上游 `client-connection` 的 `/api` 前缀行（走 `connection/request` waterfall）+ `provideApiGroups()`，真实 HTTP 请求命中带 `{id}` 路径参数（含解码）的 GET / `openapi.json` / 带体 POST、未命中交回上游 404（含上游自有的 `/api/session.export`）与上游 exact 路由（读到的 body 完整）。

## 取舍

1. **typebox（spike 原样）**：否掉——用户定 zod，本仓已有。
2. **每个组挂 WebServer 前缀路由（改最长前缀优先）**：否掉——动全局路由匹配，准入要重复。
3. **用上游 exact fetch 路由承载**：否掉——方法集只有 GET/HEAD/POST 且整路径精确，装不下 PUT/DELETE/PATCH 与路径参数。
4. **构建期静态 openapi.json**：否掉——多 bundle 装配、晚到组覆盖不全。
5. **汇总 `/api/openapi.json`**：否掉——用户定不做（YAGNI）。
6. **webhook 目标注册表与自动派发**：否掉——目标由调用方给，没有当前消费者。
7. **把 `apiClient` 包成 Cordis 行**：否掉——纯函数够用。
8. **callbacks 放 params 保留键或 `ApiResult`**：否掉——污染 `input` 键 ⇔ 签名键一一对应，且发送要能拿到请求上下文。
9. **`@ApiGroup` 沿用包名派生 group**：否掉——用户定显式 group 名与 version。

## 风险、已知限制与未决问题

1. **不改现有域**：示范契约不在 `src/endpoint/` 生成物里。
2. **不覆盖**：links / multipart / `Encoding` / `Parameter.content` / 一个位置多 content-type / `x-*`（装配期给键即报错，不静默降级）。
3. **SSE 帧不做 schema 校验**：帧原样，沿用 spike 口径。
4. **不做 callbacks / webhooks 的重试与签名**：出现消费者再加。
5. **`bridgeFetch` 对上游响应仍整份缓冲**：只影响本设计之外的路径。
6. **工具链导出**：要不要把 `openApiDocumentOf` 做成 CLI / 构建期产物（给文档站或外部生成器）——待有消费者再定。
