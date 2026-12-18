# 建会话时 workspace 挂载失败不回滚 agent

状态：未销账——新会话归属失败只在 `session/created` 触发行 `logger.warn` 一行留痕，会话与 agent 都留在原地
位置：`packages/agent/dsh-workspace/src/server/session-workspace-attach.ts`（`session/created` 触发行）；失败来源是 `session-workspace.host.ts` 的 `attachCreated()`（`attachSession` 抛）

**现象**

工作区域的 `SessionWorkspaceAttach` 行监听上游 `session/created`（`session/create` 与 `session/fork` 都发；覆盖所有新进入存储的会话，`subagent` 不归属），调 `SessionWorkspace.attachCreated`：会话已在某个工作区（`session/create` 指名 `workspaceId` 时上游自己 `attachSession`、复用的 blank 会话本就归属）就保持原归属、只补广播；未归属才按 cwd 挂已注册工作区。归属异步完成（不阻塞 `session/create` 返回），成功时 `workspace/follow` 推 `upsert`。失败（抛错）时：

- 会话已经在 live store 里（`session/list` 会列出它）；
- agent 已经在 `AgentLoop` 里，占着一个槽位；
- 触发行 `logger.warn` 一行摘要、不抛：`session/created` 的同步抛会 veto 创建并回滚（上游契约），异步 rejection 只被 cordis 记日志——事件挂点无法把失败传回 `session/create` / `session/fork` 的调用方。

`session/create` 指名 `workspaceId` 时上游 `commands.create` 自己 `workspace.attachSession`，失败抛 `session/workspace-attach-failed`——同样不回滚会话与 agent（上游行为，不在本仓）；指名不存在的 `workspaceId` 时上游在前置校验就抛错，不建会话。

**影响**

留下一条「列得出来、但不在任何工作区 `sessionIds` 里」的会话：`session/list` 从 store 派生，而侧栏有没有会话行由 `workspace/sessionIds` 决定（`attach` 之后才变）。界面上表现为选了工作区、输入区仍是「选择工作区」且整条禁用；后续 `session/prompt` / `session/fork` 会看到一条谁也没打算留的会话。

**触发条件**

`attach` 失败：目标 workspace 被删、会话 header 的 cwd 校验不过（`session persistence holds no such session` 一类错误也落在同一条路径上）。

**销账条件**

Done when：`attach` 失败时会话与 agent 都被回收（store 里不留这条会话、`AgentLoop` 里不留这个 agent），且有 spec 覆盖这条失败路径（现用例只覆盖「失败不 veto 建会话、不广播」：`session-workspace.spec.ts` 的「归属失败不 veto 创建」）。两条候选路线，选一条——

1. 失败路径显式回滚：从 store 移除会话，并 dispose 已建立的 agent；
2. 把 `attach` 的判断提前到「会话进 store 之前」（`attachSession` 要读 header，顺序由这条语义决定），挂载可能失败就先不建 agent。

**不修的理由**

事件挂点既不能把失败传回 `session/create` / `session/fork`，也不能回滚已建好的会话与 agent。路线 1 要给 `AgentLoop` 契约加一个 dispose 出口：`packages/agent/dsh-agent-loop/src/contract/agent-loop.contract.ts` 现在只有 `config` / `create` / `createAgent` / `resume`，加一个「只为这条失败路径存在」的方法要连带定它的语义（会话是否一起销毁、是否发事件）。路线 2 要重排「建会话 → 落 header → attach」的既有顺序，而这条顺序正是 `packages/agent/dsh-workspace/src/__tests__/session-workspace.spec.ts` 断言的行为。
