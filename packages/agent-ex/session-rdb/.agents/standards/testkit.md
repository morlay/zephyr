# 测试支撑（testkit）

- 这份管 `src/__tests__/support/**` 的分层、谁能用谁、造数据的 fixtures 归谁、替身替什么。
- 不写产品行为；上游 `@deepseek-ai/dsh-agent-loop-testkit` 能覆盖的一律不重写，`vendor/**` 只读。
- 相邻：测试的 L1–L3 分层与命令见[测试与验证](./TESTING.md)，spec 放哪见[面与依赖方向](./CODE_LAYOUT.md)；格式见根 [文档格式](../../../../../.agents/standards/RECORD_FORMAT.md)。

## 支撑的层级

```mermaid
graph BT
  domain["域的 ./testing<br/>fixtures / 契约套件 / 最小装配"] --> base
  base["base.ts<br/>唯一的装配入口 mountRows"] --> ext["host.ts · e2e-host.ts · e2e-client.ts · e2e-render.tsx"]
  ext --> mgr["manager-flow.ts → manager-render.tsx"]
```

1. **必须** 域的 `./testing` 是 fixture 的 home：会话域 `@morlay/dsh-session/testing`、落盘 `@morlay/dsh-session-persistence/testing`、工作区 `@morlay/dsh-workspace/testing`、DSL `@morlay/zephyr/testing`。同一份 fixture 在仓库里只有一处，本包不复制。
2. **必须** `support/base.ts` 是唯一建 ctx 的地方：`createCtx` / `mountRows` / `mountOnto` / `mount` / `publish`（`createTestingAppEnv` 来自 `@morlay/zephyr-app/testing`）。装配只有一处入口 `mountRows`，用例不自己起一棵树。
3. **应当** 每个扩展只做一件事，组合 base 或域的 `./testing`：`host.ts`（整包宿主面）、`e2e-host.ts` / `e2e-client.ts` / `e2e-render.tsx`（真 wire + 真 RDB + DOM）、`manager-flow.ts` / `manager-render.tsx`（管理页 L3）、`wait.ts`、`sqlite.ts`、`zip.ts`、`downstream.ts`（下载与元素读取）、`impl.ts`（按实现面读）、`session-v3.ts`（旧形状）。

谁能用谁**单向**：扩展 → base → 域的 `./testing`。并列的扩展之间不互相 import；要共用就下沉到 base 或域 `./testing`。
唯一的「上段组合下段」是 `manager-flow.ts`：它把 `e2e-host.ts` 的真宿主与 `sqlite.ts` 的同步句柄装成管理页的 L3 链，不是两个替身互相借用。
判据（规则 3、单向）：`rg -n 'from "\./' src/__tests__/support`，每行必须落在「扩展 → base」或 `manager-flow.ts` 的那三行（base / e2e-host / sqlite）。

## 造数据

1. **必须** 会话日志从域取：`@morlay/dsh-session/testing` 的 `meta`、`turnLog`、`userMessage`、`assistantMessage`、`eventOf`；要上游真实形状（入队加领取）用 `inboxTurnLog`。
2. **必须** 会话本身：`@morlay/session-rdb/testing` 的 `createSessionOf`（真 `Session`）与 `detachedSessionOf`（只为折叠，不落库）。
3. **可以** 管理页数据：`manager-flow.ts` 的 `seedTitledSession`、`seedSessionAt`、`seedToolSession`、`corruptSessionEvent`、`dropSessionCounts`、`archiveSessionsInDb`、`deleteSessionInDb`。
4. **可以** 库里的形状：`@morlay/session-rdb/testing` 的 `storedEventOf` / `dataFieldOf` / `surfaceEvent`——断言要按落库后的形状读，不按入参猜。
5. **可以** 导入包：`zip.ts` 的 `zipOf(entries)`——用例只拼目录形状，压缩算法本身不是判据。

判据（规则 1）：`rg -n 'export function (turnLog|meta|eventOf)' src/__tests__/support` 必须零命中。

## 替身

替身只替**这一层够不到的东西**，替得越少越好。

1. **必须** 模型与 agent 目录：`e2e-host.ts` 的 `AgentDirectoryStub`（`MOCK_REPLY_PREFIX`）。没有真 key，L3 只 mock 模型。
2. **必须** workspace 域记录：装域给的 `FakeWorkspaceRegistry`（`@morlay/dsh-workspace/testing`）。成员归属归 workspace 域，本包只经 `WorkspaceRegistry` 端口用它。
3. **必须** 上游 composer 的输入面与 `LiveSession`：`e2e-client.ts` 的 `ComposerStub`。真 composer 归上游 `ui-conversation`，本包只判「草稿落在哪个会话、附件有没有挂回去、窗口有没有重读」。
4. **可以** happy-dom 缺的那两件：`downstream.ts` 的 `captureDownloads()` 与 `elementOf()`；装法与为什么要 `Object.defineProperty`、要 `instanceof`，写在它的头注里。

**应当**：新增一处替身要在本节写一句「它替的是哪个够不到的面」。判据挂不上（要判断「够不到」是否成立），评审人工。
