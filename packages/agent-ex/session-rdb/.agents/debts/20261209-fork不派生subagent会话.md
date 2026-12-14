# fork 不派生 subagent 会话（派生分支下列不出源会话的子代理）

状态：未销账——上游 fork 只切主会话日志前缀，子代理会话一个都不跟过来。
位置：上游 `vendor/deepseek-harness/packages/api/session-controller/src/commands.ts`（`fork`）；归属读的是 `src/data/store/read-model.ts` 的 `t_sessions.f_parent_session`

## 现象

fork 出来的子会话里，源会话派发过的子代理会话一个都不在：子会话没有父引用，子代理仍挂在源会话下。

## 影响

派生分支的右栏「子代理」为空，分支上下文里也看不到子代理的产出；源会话的子代理不会重复出现，不串数据。
就地截断（编辑 / 重试）不走 fork，所以子代理血缘天然还在。

## 触发条件

产品把「分支要带子代理」当需求提出来时先还；在那之前它只是分叉按钮的一处缺口。

## 销账条件

上游 fork 能带出子代理会话（或有可查的血缘），或产品明确「分支不带子代理」并给 UI 文案；届时要重写本条的「影响」并补一条列表判据。

## 不修的理由

子代理是独立的 Session（`parent_session` 指向父），不是主日志里的事件，「切前缀」切不到它们；自己补要把 `parent_session` 改写到子会话，等于改上游语义，得单独开 ADR。
