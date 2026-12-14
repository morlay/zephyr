# 代码结构

- 这份管 `src/**` 的目录、文件粒度、命名与依赖方向。
- 不定包出口形状（包根与 `./contract` / `./endpoint` / `./server` / `./ui` / `./testing`），不定上游 `dsh-*` 契约与 `zephyr-rdb` 的内部结构。
- 相邻：读口径见[三类读](./READ_PATH.md)，命令与 spec 怎么跑见[测试与验证](./TESTING.md)，夹具见[夹具与替身](./TESTKIT.md)；格式见根 [文档格式](../../../../../.agents/standards/RECORD_FORMAT.md)。

## 规则

1. **必须** 按面分目录：`data/`（落盘、事件、日志、派生）、`admin/`（查询、统计、一致性、导入导出、运维）、`storage/`（接管、投影检查点），加上既有的 `contract/` `endpoint/` `server/` `ui/`。读代码先判「哪一面」。
2. **必须** 每个文件只做一件事，非 spec ≤ 300 行：一句话说得清、且不含「和」。
3. **应当** 按面命名：数据面用名词（`write-path`、`live-routing`）；管理面用对象或动作（`maintenance`、`consistency`）；纯函数不带后缀；`*.service.ts` 只用于装配注入点。
4. **必须** 依赖只向下，反向 import 即错。
5. **必须** spec 按接缝命名并按面放：`<面>/__tests__/`；根 `src/__tests__/` 只放跨面集成与 `support/`；单文件 ≤ 500 行。
6. **应当** 移动纪律：一次只做「移动」、「改名」、「拆文件」之一。

```mermaid
graph LR
  contract --> data
  data --> admin
  admin --> endpoint
  admin --> server
  contract --> endpoint
  endpoint --> ui
  data --> storage
  root["包根 index.ts"] --> contract
  root --> server
```

`contract` 不认识任何实现；`ui` 只认 `contract` 与 `endpoint`；`storage` 依赖 `data`，`data` 不反向依赖。

## 判据

1. 面之间的边（规则 4）：`just audit` 的「面边界」必须 ✓，边矩阵是它的 `FACE_EDGES`；根目录只剩 `index.ts`。
2. 每个面各有 `__tests__/`，浏览器半在 `src/ui/**/__tests__/`（规则 5）：`ls src/*/__tests__ src/ui/**/__tests__`。
3. 行数两档（规则 2、5）：`find src \( -name '*.ts' -o -name '*.tsx' \) | xargs wc -l | sort -rn`，照输出判 ≤ 300 / ≤ 500；存量不抄进记录，未拆完的见[债](../debts/20261127-spec超500行的文件.md)。
4. 表名只在 `data/store/**`、`data/entities/**` 的代码里出现（注释不算；跨包那条见[债](../debts/20261209-两条结构判据应进审计.md)）：`rg -n 't_session_|t_events' src -g '*.ts'`，逐行核是 SQL 还是说明。
5. 整包回归不回退：`pnpm exec vitest run packages/agent-ex/session-rdb`。

规则 3、6 挂不上判据，评审人工：命名说得出「哪一面」、一次只做一类移动，只能读 diff 判。

## 例外

- **不拆包**：数据面、管理面、表现面同库同事务，拆了就没有原子性。
- **不改出口形状**：`contract/**` 的签名只随结构性移动而动，逻辑改动另开一轮。
- **存量超 300 行可以缓**：边界是一次只拆一个文件、每次跑整包门禁，不与功能改动混在同一轮。
