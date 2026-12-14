# 上游 `session/fork` 不配平 `inbox`（分叉会继承没人领的待发输入）

状态：未销账——分叉出来的子会话会带上源会话里已入队、还没被领取的输入。
位置：上游 `vendor/deepseek-harness/packages/api/session-controller/src/commands.ts`（`fork`）与 `core/agent-loop/src/inbox.ts`（折叠）；本包的入口 `src/ui/session-editor/session-editor.store.ts`（`forkChild`）

## 现象

按日志前缀切出来的子会话，若切点落在「入队」与「领取」之间，会凭空多出一条待发输入：它显示在输入框上方，并在子会话下一次唤醒时真的发给模型。

## 影响

分叉按钮每次点都可能中；子会话下一次唤醒会把那条旧输入也发出去，用户看到的是「没发过的话被发了」。
编辑 / 重试不走 fork（就地截断），所以那条链不受影响。

## 触发条件

点分叉、且切点之前有已入队但没被领取的输入。

## 销账条件

上游 `fork` 自己清掉子会话里未被领取的入队（或明确声明「派生继承待发输入」是设计并给出配平判据），或本包在 `forkChild` 里补一跳（`session/projections` 读 id → `session/updateQueue { kind: "remove" }` 逐条删）并配一条用例。

## 不修的理由

根因在上游：fork 只按事件前缀复制、不知道 inbox（`commands.fork` 里没有一行 inbox 代码，是副作用）。
在本包补那一跳要新增两次 wire 往返（读投影 + 逐条删），还要确认子会话唤醒不会被抢在删除之前，属独立一轮。
