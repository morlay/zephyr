# fork 不派生 subagent 会话（派生分支下列不出源会话的子代理）

状态：**未销账**——这是上游 `session/fork` 的形状（只切主会话日志前缀），我们这边也不改；真机上的症状是「fork 之后 subagent 全没了」。
v4 处置：仍有效 —— v4 的 fork 仍只切主会话日志（写继承行），不派生 subagent 会话。
v5 处置：**编辑 / 重试不再走 fork**（[ADR](../adrs/20261214-rewind走就地截断与软删.md)），所以这条债只剩「分叉」按钮 —— 就地截断不移动父会话，子代理的血缘天然还在。
位置：上游 `vendor/deepseek-harness/packages/api/session-controller/src/commands.ts` 的 `fork`（只 `source.data.fork` + `agents.createFromData`，不写 `parentSession`、不碰 subagent 会话）；列表侧的归属读的是 `t_sessions.f_parent_session`（`packages/agent-ex/session-rdb/src/data/store/read-model.ts`）。

**现象**

fork 出来的子会话里，源会话派发过的子代理会话一个都不在：会话行没有父引用（`f_parent_session` 为空），子代理会话仍然挂在源会话下。
真机样本：`session-d049c8d9-…`（19693 条事件）下有 22 个 `origin = subagent` 的子会话；fork 出的 `session-cc5a43b5-…` 的 `f_parent_session` 为 NULL，那 22 个一个都不跟过来。

**根因（上游侧）**

```
commands.ts:300  source.data.fork(childId, { at, meta })      只切主会话的事件前缀
commands.ts:303  meta: { ...(origin === "side" ? { parentSession } : {}) }   普通 fork 不写父引用
```

子代理会话是**独立的 Session**（`parent_session` 指向父会话），不是主日志里的事件，所以「切前缀」切不到它们；
而 `parentSession` 只在 `origin === "side"` 时才写，于是子会话连「从哪来」都没有记录——UI 无从按血缘列出它们。
本包只在库里落 `f_seed_length`（继承前缀长度），血缘在数据面上只剩这一个数（判据：`session-editor.fork.spec.dom.ts` 的 `expect(childHeader?.parentSession).toBeUndefined()`）。

**影响面**

- 派生分支的右栏「子代理」为空；源会话的 22 个子会话仍归源会话，不会重复出现（不会串数据）。
- 分支上的模型上下文里也看不到子代理的产出（上游 fork 只复制主日志前缀），这是同一个原因的另一面。

**销账条件**

Done when：上游给 fork 一个派生面（把源会话的子代理会话按同一策略重挂 / 复制到子会话，或写一条可查的血缘），
或产品明确「分支不带子代理」是设计并给出 UI 文案。届时要重写这条记录里的「影响面」并补一条列表判据。

**若要自己补（需先评审）**

在 `packages/agent/dsh-conversation/src/server/api-session.provide.ts` 的 fork 包装（已经在那里补工作区归属）里追加一跳：
把源会话的 subagent 会话按 `parent_session` 改挂到子会话——代价是 `parent_session` 这一事实被第二次写入，
源会话那边的子代理会从列表里消失，等于改上游语义，所以要单独开 ADR，不随性能改动一起做。
