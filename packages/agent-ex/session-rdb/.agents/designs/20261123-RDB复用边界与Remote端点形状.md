# 宿主边界与 REST 端点形状

状态：已实现——复用上游三面、自加行级能力与就地截断；wire 面是 `better-session` 一组。
背景：RDB 落盘要决定哪些面复用上游令牌、哪些是本包自加，以及这些能力在 wire 上长什么样。
范围：`src/contract/**`、`src/server/**`、`src/endpoint/**`：哪些面复用上游、哪些是本包加的、wire 上长什么样。
非目标：不另立落盘契约；不定义上游同名事件；不开 remote 之外的端点形态。
关联：[实现上游 SessionHandle 模型的理由](../adrs/20261105-实现上游SessionHandle模型.md) · [上游 import 的唯一具名例外](../adrs/20261214-上游import的唯一具名例外.md) · [对话管理页](./20261123-对话管理页.md) · [会话日志、派生与继承](./20261209-会话日志、派生与继承.md)

## 一、决定

1. **落盘契约**：实现上游 `SessionPersistence`（handle 模型），不另立契约——消费方只按这个令牌取持久化，第二份契约就是第二份真相。
2. **与官方 jsonl 的关系**：同一令牌的**替换实现**，装配面二选一——换掉默认实现不改消费方，装配清单里成对替换。
3. **行级能力**：同一实例再实现 `SessionRdbStore`，用 `asRdbStore()` 探测，探测失败给指名错误——上游令牌没有行级方法，多出来的能力只能挂在自己声明的面上。
4. **事件**：订阅上游 `SessionEvents`（created / event / flush / disposed）——上游读面按事件推进，本包定义同名事件就分叉成两条。
5. **wire 形态**：只有 REST（`@ApiGroup`），二进制（zip）以 base64 双向走 JSON——浏览器半只经 `apiClient` 调用，另开端点形态要多一条序列化与鉴权路径。
6. **错误**：走统一错误体 `{ code, msg, errors[] }` 的码（`errors[0].code` 带域码），`apiClient` 抛 `ResponseError`，客户端按码分派、不解析文案——文案会改，码是契约。
7. **默认值**：配置默认值归 `zephyr-rdb`，后端身份默认值归本包（写死）——默认值跟着配置口径的 owner 走，两处各写一份就会漂。

## 二、现状事实

- **契约**：`src/contract/**` 声明本包自己的令牌与 wire 形状；上游令牌（`SessionPersistence` / `SessionEvents`）从这里再导出或直接实现。
- **端点**：`src/endpoint/better-session.endpoint.ts` 的 `BetterSessionEndpoint`（`@ApiGroup("better-session", "v1")`，十六条路由，见[better-session 的 RESTful API](./20261217-better-session的RESTful-api.md)）；宿主实现 `src/server/better-session.endpoint.ts` 的 `BetterSessionEndpointDefault`。
- **值边**：`src/endpoint/**` 出两端共用的契约与值（含 `cutOf`、`replay-content` 这类纯函数），浏览器半与宿主半都从这里取。
- **表名归属**：表名只出现在 `src/data/store/**` 与 `src/data/entities/**`，管理面与端点不拼表名。
- **唯一的上游 import 例外**：`src/ui/session-editor/session-editor.store.ts` 的 `ui-conversation` 草稿交接（[ADR](../adrs/20261214-上游import的唯一具名例外.md)）。

## 三、模块边界与接口

```mermaid
flowchart TD
  B[浏览器半] -->|REST /api| G["/api 网关"]
  G --> BE["better-session 端点行"]
  BE --> H["宿主行：管理面 / 控制面"]
  H --> P["SessionPersistence 令牌实现"]
  P --> Z["zephyr-rdb：表定义 / 方言 SQL / 迁移"]
  H --> ST["SessionRdbStore 行级能力，asRdbStore 探测"]
```

```mermaid
flowchart LR
  C[浏览器] -->|/api/better-session/v1/…| G2["/api 网关"]
  G2 --> E2[本包端点行]
  E2 --> H2["宿主行"]
  H2 --> D[(会话库)]
  H2 -->|zip 以 base64| C
```

- 复用上游的三面：**落盘令牌**（`SessionPersistence`）、**事件**（`SessionEvents`）、**wire 网关**（端点注册与分派）；本包只声明组与方法。
- 自加的两面：**行级能力**（`SessionRdbStore`：列表、统计、导入导出、整理、压缩）与**就地截断**（`POST /sessions/{sessionId}/rewind`；上游 `SessionHandle.append` 写明 committed events 不会被改写，就地截断是实现方的额外能力，只能活在自己的面上）。
- **接口**：「名字即动作」——一个组 `better-session`，动作由路径与 HTTP 方法决定，不带 `action` 字段；未注册的端点 404；行级能力探测失败时错误指名，不返回 `undefined`；二进制一律 base64，客户端不自己拼 multipart。
- **深度**：删掉这一层，浏览器半只能直接开库；删掉行级能力那一面，管理页的列表 / 统计 / 整理就没有落点（上游令牌里没有这些方法）。

## 四、行为与边界

1. **正常路径**：浏览器 `/api/better-session/v1/…` → 载体分派 → 端点行 → 宿主行 → 会话库，结果按 `ApiResult` / 统一错误体回。
2. **错误**：错误码由宿主行给（`SESSION_NOT_FOUND` / `SESSION_NOT_ARCHIVED` / `SESSION_ROWS_INVALID_PAGE` …），客户端按码分派；未知码走兜底文案。
3. **二进制**：`exportSession` / `createSessionImport` / `exportSessions` / `createSessionImportsBatch` 走 base64 的 zip；批量逐条结算，坏的一条带域码，整批不回滚。
4. **行级探测**：`asRdbStore()` 拿到就是同一实例的行级面，拿不到给指名错误（不是静默降级成空能力）。
5. **装配**：本包与官方 jsonl 二选一，同一令牌注册两次直接抛。
6. **取消与并发**：端点本身不持状态，异步作业（整理 / 压缩 / 导入）的状态与取消见[失败面、并发与维护](./20261209-失败面、并发与维护.md)。

## 五、验收判据

1. 同一令牌只有本包一个提供者。
2. 端点可经 `/api/better-session/v1/…` 调通，未注册的端点 404。
3. 十六条路由的 method + path 与设计资源表逐条相等（多了 / 少了 / 改错路径都红）。
4. 行级能力探测失败时错误指名，不返回 `undefined`。
5. 运行期零上游实现 import，除那一处具名例外。
6. 表名只出现在数据面，管理面与端点不拼表名。

## 六、取舍

1. **不另立落盘契约**：消费方只按上游令牌取持久化，第二份契约就是第二份真相。
2. **不开 GraphQL 之类的端点形态**：浏览器半只经 `apiClient` 调 REST；多一种形态就多一条序列化与鉴权路径。
3. **行级能力挂在自声明的面上、不进上游令牌**：扩上游令牌要动能力层，而这条能力只有管理面消费。
4. **默认值跟着 owner 走**：配置默认值归 `zephyr-rdb`，后端身份默认值（写死）归本包。

## 七、不做与已知债

1. 不给上游令牌加行级方法：那要动能力层（`packages/agent/`），本层只做「往既有槽位追加行」。
2. 不替 `/api` 网关做鉴权与序列化：端点只声明组与方法。
3. 已知边界：唯一的一处上游 import 具名例外只降不升，出现第二处即红（[ADR](../adrs/20261214-上游import的唯一具名例外.md)）。
