# 测试与验证

- 这份管命令入口、测试分层、接缝索引、环境门与未覆盖。
- 不写产品行为；通用规则（证据矩阵、失败处理、发布纪律）见根仓库的[证据矩阵与发布纪律](../../../../../.agents/standards/HOW_TO_VERIFY.md)。
- 相邻：spec 放哪见[面与依赖方向](./CODE_LAYOUT.md)，夹具与替身见[夹具与替身](./TESTKIT.md)；格式见根 [文档格式](../../../../../.agents/standards/RECORD_FORMAT.md)。

## 命令入口

1. **必须** 整包回归：`pnpm exec vitest run packages/agent-ex/session-rdb`（每次改行为都跑；计数看命令输出，不抄进记录）。
2. **必须** 静态检查：`pnpm exec oxlint packages/agent-ex/session-rdb`（类型门与 lint，每次改代码都跑）。
3. **必须** 结构性判据：`just audit`（改目录、出口或文档引用之后跑）。
4. **必须** 真 PostgreSQL：`TEST_PG_URL=… pnpm exec vitest run --project node <pg spec>`（改 PG 分支或迁移时跑）。

测试一律走**包名**（`@morlay/session-rdb`、`…/endpoint`、`…/server`、`…/ui`）：等于顺手守住 `exports`。

## 分层

```mermaid
flowchart LR
  L1["L1 纯函数与 SQL 渲染"] --> L2["L2 headless 自闭环<br/>真装配 + 真库 + 真接口"]
  L2 --> L3["L3 UI + server 真 flow<br/>只 mock LLM"]
  L4["L4 真 PostgreSQL<br/>TEST_PG_URL 门控"]
```

1. **必须** L1：纯函数与 SQL 渲染断言，直接调函数或 `render()`；不碰装配。
2. **必须** L2：真装配 + 真库 + 真接口（REST 走 `support/api.ts` 的 `apiCall` 交给 `ApiRouter`；契约面入口直调服务），不渲染 UI；设施是 `support/host.ts` 的 `startHarness` / `startAt`。
3. **应当** L3：真装配 + 真库 + 真 wire（REST 端点经 `localApiFetchOf` 打到宿主那份 `ApiRouter`；上游 remote 组走真传输）+ 真页面，只 mock 模型；设施是 `support/e2e-{host,client,render}` 与 `support/manager-flow`。L3 不 mock 服务端与数据层。
4. **必须** L4：真 PostgreSQL，容器不在时整组 skip；设施是 `packages/zephyr/zephyr-rdb/tool/pg` 的 compose 与 `createPostgresTestDatabase`。

**应当**：业务改动同时要 L2（接口与库）与 L3（用户看得见的那条链）；只改了一侧就在评审里说一句为什么。

## 接缝索引

这里是入口，不是清单：判据写在**各自 spec 的文件头注释**里（谁守哪条、为什么这样断言），这里只回答「改到哪一面，该看哪些 spec」。完整清单用命令取：

```sh
find packages/agent-ex/session-rdb/src -name '*.spec.*' | sort
```

每面留一组代表，路径相对 `src/`：

- 根 `__tests__/`：出口与面边界、持久化契约、读入口——`__tests__/{exports,boundaries,persistence-contract,read-entry}.spec.ts`。
- `data/`：落盘与写、迁移与结构漂移、继承与截断——`data/__tests__/{persistence,write-guard,migration-state,schema-drift,session-inheritance,rewind}.spec.ts`。
- `admin/`：查询与搜索、管理动作、一致性——`admin/__tests__/{session-query,search-filter,admin,organize-batches,consistency}.spec.ts`。
- `storage/`：接管与投影检查点——`storage/__tests__/{storage-takeover,projection-cache,domain-storage-shape,workspace-registry}.spec.ts`。
- 根 `__tests__/` 另有契约声明守卫：`__tests__/api-contract.spec.ts`（`@ApiGroup` / 十六条路由表 / operationId 唯一 / 旧 `@RemoteGroup` 零残留）。
- `endpoint/`：REST 面的行为与契约（真实 HTTP）、纯函数（切点、配平、重放内容）——`endpoint/__tests__/{endpoint,session-edit,cancellation,better-session,cut,balance,replay-content}.spec.ts`。
- `ui/`：消息动作与分叉、对话管理页（含 L3 全链路）——`ui/session-editor/__tests__/session-editor.store.spec.dom.ts`、`ui/conversation-manager/__tests__/conversation-manager-flow{,.archive,.import,.time}.spec.dom.tsx`。

## 纪律

1. **必须** 断言落在「必然变化」的那一格：写之前问「这个动作什么都没做，这条会红吗」。不会红等于没测。反例：断言「seq 从 0 连续」在完全没截断的日志上也成立。
2. **必须** 动作异步发起时先等库：断言前 `waitFor` 读库，不要点完立刻读，那会把「还没跑」误判成「没生效」。
3. **必须** L4 只在有真库时跑：PG 相关断言必须在 `TEST_PG_URL` 下复现，不许拿「语句序列对得上」当已验证。

纪律 1、2 挂不上判据，评审人工：读用例判「这个动作不做，这条会不会红」与「点完到断言之间有没有等库」。

## 未覆盖（有明确原因）

- PG 的其余方言差异（连接与库身份、聚合 int8、JSON 提取、本地日、事务串行、自定义 schema）：归 `packages/zephyr/zephyr-rdb` 的用例，本包只覆盖会话、搜索、迁移、附件那几条（[完整库设计](../../../../zephyr/zephyr-rdb/.agents/designs/20261120-完整库设计.md) 的「验收与验证」）。
- 真实模型用量数值：测试日志里没有 usage 行，`usage` 用例只验形状与范围语义。
- 跨世代逐版迁移：本包没有可造的旧世代数据。
- 内核级隔离：本包不碰沙箱，Seatbelt / bwrap 的真机行为归 `configurable-sandbox` 的规范。

## 改行为时同时改什么

1. **必须** 编辑、派生、重放的语义：[编辑动作的切点与重放](../designs/20261210-编辑动作的切点与重放.md) 或[会话日志、派生与继承](../designs/20261209-会话日志、派生与继承.md)。
2. **必须** 读口径、写路径、迁移：对应的设计篇，加[三类读](./READ_PATH.md)。
3. **必须** 接缝、分层、夹具：本文与[夹具与替身](./TESTKIT.md)。
4. **必须** 明知不修、等上游或等外部：[债](../debts/)，写法见根 [文档格式](../../../../../.agents/standards/RECORD_FORMAT.md)。
