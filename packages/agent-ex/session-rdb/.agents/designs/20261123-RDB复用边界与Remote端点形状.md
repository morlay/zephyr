# 宿主边界与 Remote 端点形状

状态：已实施（2026-12-09）。
范围：`src/contract/**`、`src/server/**`、`src/endpoint/**`：哪些面复用上游、哪些是本包加的、wire 上长什么样。
非目标：不另立落盘契约；不定义上游同名事件；不开 remote 之外的端点形态。
关联：[实现上游 SessionHandle 模型的理由](../adrs/20261105-实现上游SessionHandle模型.md) · [上游 import 的唯一具名例外](../adrs/20261214-上游import的唯一具名例外.md) · [对话管理页](./20261123-对话管理页.md) · [会话日志、派生与继承](./20261209-会话日志、派生与继承.md)

## 一、决定

1. **落盘契约**：实现上游 `SessionPersistence`（handle 模型），不另立契约——消费方只按这个令牌取持久化，第二份契约就是第二份真相。
2. **与官方 jsonl 的关系**：同一令牌的**替换实现**，装配面二选一——换掉默认实现不改消费方，装配清单里成对替换。
3. **行级能力**：同一实例再实现 `SessionRdbStore`，用 `asRdbStore()` 探测，探测失败给指名错误——上游令牌没有行级方法，多出来的能力只能挂在自己声明的面上。
4. **事件**：订阅上游 `SessionEvents`（created / event / flush / disposed）——上游读面按事件推进，本包定义同名事件就分叉成两条。
5. **wire 形态**：只有 remote，二进制（zip）以 base64 双向走 JSON——浏览器半只经 remote 调用，另开端点形态要多一条序列化与鉴权路径。
6. **错误**：走 `RemoteResultWire` 的 `error.code`，客户端按码分派、不解析文案——文案会改，码是契约。
7. **默认值**：配置默认值归 `zephyr-rdb`，后端身份默认值归本包（写死）——默认值跟着配置口径的 owner 走，两处各写一份就会漂。

## 二、现状事实

- **契约**：`src/contract/**` 声明本包自己的令牌与 wire 形状；上游令牌（`SessionPersistence` / `SessionEvents`）从这里再导出或直接实现。
- **端点**：`src/server/session-admin.endpoint.ts`（组 `sessionAdmin`：管理面动作）与 `src/server/session-edit.endpoint.ts`（组 `sessionEdit`：`rewind`）；端点方法集与上游逐字相等由 `src/__tests__/remote-contract-methods.spec.ts` 守。
- **值边**：`src/endpoint/**` 出两端共用的契约与值（含 `cutOf`、`replay-content` 这类纯函数），浏览器半与宿主半都从这里取。
- **表名归属**：表名只出现在 `src/data/store/**` 与 `src/data/entities/**`，管理面与端点不拼表名（`src/__tests__/table-ownership.spec.ts`）。
- **唯一的上游 import 例外**：草稿交接那一处，见 [ADR](../adrs/20261214-上游import的唯一具名例外.md)，判据是 `src/__tests__/boundaries.spec.ts`。

## 三、模块边界与接口

```mermaid
flowchart TD
  B[浏览器半] -->|remote 调用| G[上游 Remote 网关]
  G --> SA["sessionAdmin 端点行"]
  G --> SE["sessionEdit 端点行"]
  SA --> H["宿主行：管理面 / 控制面"]
  SE --> H
  H --> P["SessionPersistence 令牌实现"]
  P --> Z["zephyr-rdb：表定义 / 方言 SQL / 迁移"]
  H --> ST["SessionRdbStore 行级能力，asRdbStore 探测"]
```

```mermaid
flowchart LR
  C[浏览器] -->|POST /api/sessionAdmin/方法| G2[Remote 网关]
  G2 --> E2[本包端点行]
  E2 --> H2["宿主行"]
  H2 --> D[(会话库)]
  H2 -->|zip 以 base64| C
```

- 复用上游的三面：**落盘令牌**（`SessionPersistence`）、**事件**（`SessionEvents`）、**wire 网关**（端点注册与分派）；本包只声明组与方法。
- 自加的两面：**行级能力**（`SessionRdbStore`：列表、统计、导入导出、整理、压缩）与**`sessionEdit`**（上游 `SessionHandle.append` 写明 committed events 不会被改写，就地截断是实现方的额外能力，只能活在自己的面上）。
- **接口**：「名字即动作」——一个组 `sessionAdmin`，动作由方法名决定，不带 `action` 字段；未注册的端点 404；行级能力探测失败时错误指名，不返回 `undefined`；二进制一律 base64，客户端不自己拼 multipart。
- **深度**：删掉这一层，浏览器半只能直接开库；删掉行级能力那一面，管理页的列表 / 统计 / 整理就没有落点（上游令牌里没有这些方法）。

## 四、行为与边界

1. **正常路径**：浏览器 `POST /api/sessionAdmin/<方法>` → 网关分派 → 端点行 → 宿主行 → 会话库，结果按 `RemoteResultWire` 回。
2. **错误**：错误码由宿主行给（`SESSION_NOT_FOUND` / `SESSION_NOT_ARCHIVED` / `SESSION_ROWS_INVALID_PAGE` …），客户端按码分派；未知码走兜底文案。
3. **二进制**：`export` / `import` / `exportMany` / `importMany` 走 base64 的 zip；批量逐条结算，坏的一条带域码，整批不回滚。
4. **行级探测**：`asRdbStore()` 拿到就是同一实例的行级面，拿不到给指名错误（不是静默降级成空能力）。
5. **装配**：本包与官方 jsonl 二选一，同一令牌注册两次直接抛。
6. **取消与并发**：端点本身不持状态，异步作业（整理 / 压缩 / 导入）的状态与取消见[失败面、并发与维护](./20261209-失败面、并发与维护.md)。

## 五、验收判据

1. 同一令牌只有本包一个提供者：`src/__tests__/exports.spec.ts`「包根出契约 + 默认实现（装配函数在 ./server，root 不 import server/）」。
2. 端点可经 `/api/sessionAdmin/<方法>` 调通，未注册的端点 404：`src/endpoint/__tests__/endpoint.spec.ts` 的逐组用例（如「rows 给出会话行（含标题与归档标记）并按页返回」）。
3. 端点方法集与上游契约逐字相等（组名写错 / 漏方法会红）：`src/__tests__/remote-contract-methods.spec.ts`「本包的每个组都对得上上游（或它就是自己编 descriptor 的那一份）」。
4. 行级能力探测失败时错误指名，不返回 `undefined`：`src/endpoint/__tests__/endpoint.spec.ts` 的失败态用例 + `src/server/session-admin.endpoint.ts` 的 `asRdbStore()` 分支。
5. 运行期零上游实现 import，除那一处具名例外：`src/__tests__/boundaries.spec.ts`「上游 import 只有那一处具名例外（草稿交接），出现第二处即红线」。
6. 表名只出现在数据面，管理面与端点不拼表名：`src/__tests__/table-ownership.spec.ts`「表名只出现在 data/store 与 data/entities（管理面与端点不拼表名）」。
7. 整包回归全绿：`pnpm exec vitest run packages/agent-ex/session-rdb`。

## 六、取舍

- **不另立落盘契约**：消费方只按上游令牌取持久化，第二份契约就是第二份真相。
- **不开 GraphQL / REST 之外的端点形态**：浏览器半只经 remote 调用；多一种形态就多一条序列化与鉴权路径。
- **行级能力挂在自声明的面上、不进上游令牌**：扩上游令牌要动能力层，而这条能力只有管理面消费。
- **默认值跟着 owner 走**：配置默认值归 `zephyr-rdb`，后端身份默认值（写死）归本包。

## 七、不做与已知债

- 不给上游令牌加行级方法：那要动能力层（`packages/agent/`），本层只做「往既有槽位追加行」。
- 不替上游的 wire 网关做鉴权与序列化：端点只声明组与方法。
- 已知边界：唯一的一处上游 import 具名例外只降不升，出现第二处即红（[ADR](../adrs/20261214-上游import的唯一具名例外.md)）。
