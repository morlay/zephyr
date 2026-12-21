# fork 出的子会话列不出源会话的子代理

状态：未销账——上游 fork 只切主日志前缀、普通 fork 连 `parentSession` 都不写，分支下列不出源会话的子代理。
位置：`src/data/store/inheritance.ts` / `forkChild`

## 现象

fork 派生的子代理会话以 `parent_session` 挂在源会话名下；上游 `session/fork` 不写 `parentSession`，fork 出来的分支下看不到源会话的子代理。

## 影响

从父会话分叉后，子代理血缘在列表与树里断掉；编辑 / 重试走就地截断不受影响（子代理血缘天然还在）。

## 触发条件

1. 源会话带 subagent 子会话。
2. 用户点分叉。

## 销账条件

上游 `session/fork` 按切点派生或重挂子代理会话，本包 `forkChild` 跟着改。

## 不修的理由

等上游：本包改 `parent_session` 等于改上游语义——谁的儿子是谁不由持久层说了算。
