# workspace 远程面与流式 wire

状态：已实现——`workspace/follow` 的流式帧、命令的增量广播、两组的客户端形态与 `directoryPicker/*` 的宿主机能都是当前形态。
背景：工作区域的列表要随命令增量更新，而上游的 feed 在本装配里收不到事件——要定 wire 形态与两端归属。
范围：`remote.workspace` 这一组的 wire 形态与两端归属：宿主行注册哪些端点、增量从哪来、客户端怎么接、目录选择的宿主机能在哪（界面两行不在这里）。
非目标：会话组的 wire（home 在 [`dsh-conversation`](../../../dsh-conversation/.agents/designs/20261109-对话域边界与交付物归属.md)）；框架层的 `Remote` / `$stream` 实现（home 在 `packages/zephyr/zephyr-app`）。
关联：[深层模块审计](../../../.agents/designs/20261029-深层模块审计.md)（`WorkspaceRegistry` / `DirectoryPickerBackend` 两条接缝）· 根 [浏览器半怎么写](../../../../../.agents/standards/UI_MODULE.md)

## 一、决定

1. **列表数据面**：本行只注册 `workspace/follow`（流），不注册 `workspace/list`。baseline 之后还有 upsert / remove / order / archived / pinned 五种增量，unary 列表表达不了。
2. **增量从哪来**：由命令的返回值折成帧广播（`WorkspaceBroadcaster`），不订阅上游 `domain/changed`。`StorageDomain` 与本行是两个兄弟作用域，cordis 事件不跨兄弟传播，订阅到的流只有 baseline。
3. **命令逻辑复用谁**：复用上游 `WorkspaceCommands`（只读 `ctx.workspaceRegistry`），不装上游 `WorkspaceController` 那一行。那一行构造里 `ctx.plugin(DirectoryPickerController)`，子插件注册在作用域里一律报错。
4. **`initializeDefault` 谁实现**：本行实现（目录策略仍用上游 `defaultWorkspaceDirectory`，建不建由注册表判定）。上游把它放在 `WorkspaceController` 上，理由同第 3 条。
5. **客户端状态机**：用上游 `ClientWorkspaceModel`，本仓只接流与转命令。它已经处理「unary 回声与流帧的先后」「removed id 不复活」这类竞态。
6. **目录选择的界面行不在本包**：`ui-workspace` / `ui-directory-picker-native` 的适配归 `@morlay/dsh-conversation` 的 `src/ui/shell/directory-picker-native-slots.ts`。上游那个 `apply` 要把两个洞绑成一个事务，而 `conversation.hero` 的位置属上游 `ui-conversation`（本装配没装）；本包只出宿主侧的两个 capability。

## 二、现状事实

- **宿主注册的端点**（`packages/agent/dsh-workspace/src/server/workspace.endpoint.ts`）：`workspace/follow` 走 `handlers.registerStream`；unary 十条——`create` / `rename` / `delete` / `insertBefore` / `insertSessionBefore` / `archiveSession` / `unarchiveSession` / `pinSession` / `unpinSession` / `initializeDefault`。unary 结果统一包成 `RemoteResult`，流式帧本身即业务值。
- **帧的判别式**（客户端按 `type` 分支）：`baseline` / `replace` / `upsert` / `remove` / `order` / `archived` / `pinned`（`src/ui/workspace-controller.service.ts`）。
- **客户端绑定**：两组的 descriptor 由各自的客户端形态在 `onInit` 里 `$mount`（`src/ui/workspace.endpoint.client.ts` / `workspace-files.endpoint.client.ts`，没有额外的 binding 行）；控制器注入读口 `RemoteGroupFaces`，`requireNow(WorkspaceEndpoint, workspaceRemoteOf)` 取面再开流（`src/ui/workspace-controller.service.ts`）。
- **流式接缝**：`Remote.$stream` 用上游 `RemoteStream`（`{ name, open, ended }`），逐帧带 `generation`，换代时重发基线。
- **目录选择的两半**：宿主侧是 `src/server/directory-picker.endpoint.ts`（`directoryPicker/*`，转发到上游 `DirectoryPickerBackend`）；界面那三处保护（稳定的 `pick` 引用、`pending` 单飞、取消后 300ms 去抖）在 `dsh-conversation` 的 `src/ui/shell/directory-picker-native-slots.ts`。
- **失败也是裸值协议**：`directoryPicker/pick` 成功回裸路径、取消回裸 `null`；native 不服务的动词（如 `directoryPicker/list`）**抛**带 `code` 的结构化错误 `directory-picker/unavailable`，不是 `{ ok: false }`。
- **准入不在本包**：`workspace/*` 的调用准入由装配面装的上游 remote-access 插件判定（`provideRemoteAccess()`，实现在 `packages/zephyr/zephyr-app/src/remote-access.service.ts`）；`WorkspaceControllerRow` 不接触它，也没有 `{ allows: true }` 这类常量。
- **工作区与会话的绑定**：上游 `session/created`（`session/create` 与 `session/fork` 都发）由 `src/server/session-workspace-attach.ts` 的 `SessionWorkspaceAttach` 行接线到 `SessionWorkspace.attachCreated`（`src/server/session-workspace.host.ts`）：会话已在某个工作区就保持原归属、只补广播 `upsert`；未归属才 `registry.resolveByPath(cwd)` 找**已注册**工作区（不按 cwd 懒创建；目录不可解析或未注册是空操作）→ `attachSession`（按会话 header 的 cwd 校验归属；已 accounted 时上游不写、不 bump `updatedAt`）→ 广播 `upsert`。`subagent` 的会话不归属；`fork` 的子会话 cwd 继承源会话，未归属时落源会话那一组。归属失败在触发行 `logger.warn` 记录、不 veto 建会话。
- **品牌铸造在契约面**：`@morlay/dsh-workspace/contract` 以**值**导出 `WorkspaceId` 工厂（本地一行纯 cast）。上游把工厂放在**宿主包根**上（`types` 子路径的文件头写明「Types only」），按值转出会给契约面收一条到宿主根的运行期边；扩展层只能用 contract / testing / endpoint 三个面。品牌铸造没有领域逻辑（`@deepseek-ai/dsh-brand` 的约定：独立副本产出的值可互换），所以复制那一行 cast，类型仍来自上游 `types`。
- **契约与守卫的落点**：`WorkspaceController` 的契约在 `src/contract/workspace-controller.contract.ts`，wire 在 `src/endpoint/workspace.endpoint.ts`，`ui/` 只放客户端形态与组件；`src/contract/*` 是生成物（`just audit` 的「契约 / 端点面只许生成物」项），`Injectable` 从 `@morlay/zephyr` 包根取；契约里要造适配行时 `fromCordis` / `kFace` 走 `@morlay/zephyr/compat`；`src/ui` 不从框架宿主包根取东西。

## 三、模块边界与接口

```mermaid
flowchart LR
  subgraph 宿主半
    WCR["WorkspaceControllerRow<br/>workspace/* wire"]
    BC["WorkspaceBroadcaster<br/>活跃 follow 流"]
    SWA["SessionWorkspaceAttach<br/>session/created"]
    SWH["SessionWorkspaceHost<br/>attachCreated"]
    DPH["DirectoryPickerHost<br/>directoryPicker/*"]
  end
  subgraph 浏览器半
    WCC["WorkspaceControllerDefault<br/>接流 + 转命令"]
    MODEL["ClientWorkspaceModel（上游）"]
  end
  REG["WorkspaceRegistry（契约）"]
  CMD["WorkspaceCommands（上游，只读 registry）"]
  DPB["DirectoryPickerBackend（契约）"]
  WCR --> CMD
  CMD --> REG
  WCR --> BC
  SWA --> SWH
  SWH --> REG
  SWH --> BC
  DPH --> DPB
  WCC -->|follow 流| WCR
  WCC --> MODEL
```

- **宿主行 `WorkspaceControllerRow`**：拥有 `workspace/*` 的 wire 注册、命令结果 → 增量帧的换算、`initializeDefault` 的语义；不拥有工作区状态机（在 `WorkspaceRegistry`）、会话内容、界面。
- **`WorkspaceBroadcaster`**：拥有活跃 follow 流的登记与帧派发；不拥有帧的业务含义（由命令方给）。包内两个消费者，没有契约。
- **客户端 `WorkspaceControllerDefault`**：拥有接流、把帧交给 `ClientWorkspaceModel`、把命令转过去；不拥有状态合并与快照缓存。
- **`SessionWorkspaceHost`**：拥有新会话的归属（`attachCreated`：按 cwd 找已注册工作区、`attachSession`、广播 `upsert`）；不拥有会话创建、触发时机、header 组装、工作区列表。
- **`SessionWorkspaceAttach`**：拥有 `session/created` 的接线（触发点、`subagent` 跳过、失败记录）；不拥有归属规则（在 `SessionWorkspaceHost`）与建会话。必需注入 `SessionWorkspace`（缺提供者装配期报错）。
- **`DirectoryPickerHost`**：拥有 `directoryPicker/*` 端点与到上游 `DirectoryPickerBackend` 的转发、失败用带 `code` 的结构化错误；不拥有对话框与界面两行。

**接口**：宿主侧对外只有 wire（组名 `workspace` + 方法名 + `RemoteResult`）；客户端对外只有两条——`$mount` 该组、经读口 `RemoteGroupFaces` 拿到面之后再开 `follow`。装配面拿到的是 `provideWorkspaceUi()` 一份清单，客户端形态排在控制器前（控制器 `inject` 读口）。

**深度**：删掉宿主行，`follow` 的增量要在每个装配点重写（上游的 feed 在本装配里收不到事件）；删掉客户端控制器，`ClientWorkspaceModel` 的接流与命令转发要在每个页面重做。两者都有深度。

## 四、行为与边界

```mermaid
sequenceDiagram
  participant P as 页面
  participant C as WorkspaceControllerDefault
  participant H as WorkspaceControllerRow
  participant R as WorkspaceRegistry
  P->>C: 挂载 → $mount
  C->>C: remote.whenNamespace("workspace")
  C->>H: follow
  H->>R: registry.list() + 归档/置顶集合
  H-->>C: 首帧 baseline
  P->>C: create / rename / pin …
  C->>H: workspace/<command>
  H->>R: 落 registry
  H-->>C: upsert / remove / order / archived / pinned
```

- **派生路径**：`session/fork` 建的子会话（`session/created`，cwd 继承源会话）经同一条触发行归属到源会话那一组 → 活跃 `follow` 流收到 `upsert`；不推帧时侧栏显示成「未分组」。
- **取消**：客户端 abort 自己的 `AbortController`（行 dispose 时），宿主侧 `follow` 随 signal 收尾；取消不发终帧。
- **失败**：会话归属失败（`attachCreated` 抛）由触发行 `logger.warn` 记录、不抛（`session/created` 的同步抛会 veto 创建）；不回收会话与 agent 是「六、取舍」里的那一项。
- **顺序**：控制器依赖客户端形态先装（`$mount` 完成之后读口才有面可取）。

## 五、验收判据

1. `follow` 首帧是 registry 的 baseline，取消即收尾。
2. 命令落 registry，且活跃流收到增量：`workspace/create` 回 `WorkspaceValue`，create 之后活跃 follow 流收到 upsert 帧。
3. 客户端把 baseline 与增量合进 store、把命令转成 `RemoteResult`：首帧 baseline 写进 store、upsert 合并进 store、create 走 `remote.workspace.create`。
4. `SessionWorkspace.attachCreated` 归属到已注册工作区并广播（已在别的已注册工作区则保持原归属、只补广播），未注册 / 缺 cwd 是空操作，attach 失败抛给调用方。
5. `session/created` 触发行：新会话与派生子会话归属同一组并广播，已在指定工作区（非 cwd 对应）时保持归属只补广播，`subagent` 不归属，失败不 veto 建会话，缺 `SessionWorkspace` 提供者装配期报错。
6. `directoryPicker/pick` 转发到 native capability，取消也是成功，非 native 动词抛结构化错误。
7. `src/ui` 不从框架宿主包根取东西（含纯类型），且 `just custom build` 绿。

## 六、取舍

- **自己写一份 workspace 状态机**：`ClientWorkspaceModel` 已处理 unary 回声与流帧的先后、removed id 不复活；抄一份要连测试一起抄。
- **用上游 `WorkspaceController.follow`**：它的 feed 订阅 `domain/changed`，跨兄弟作用域收不到事件，流只会有 baseline（页面表现为「建了工作区，列表不出现」）。
- **自己装上游 `ui-workspace` / `ui-directory-picker-native` 的 `apply`**：那两行要跨域 UI 上下文（`uiSession` / `uiWorkspace`），属会话界面大组装。
- **在本行里塞 `remoteAccess: { allows: true }` 这类常量**：准入是框架行的事，写在业务行里等于把「谁允许访问」变成工作区域的决定。
- **为框架包引业务 namespace**：客户端绑定留在业务包的 `./ui` 出口，框架只提供 `Remote` 接缝。
- **归属失败只留 `logger.warn` 一行、不回滚会话与 agent**：失败时会话已在 live store 里、agent 已在 `AgentLoop` 里占着槽位；`session/created` 的同步抛会 veto 创建并回滚（上游契约），异步 rejection 只被 cordis 记日志。两条候选路线都不在手边——显式回滚要给 `dsh-agent-loop` 的 `AgentLoop` 契约加 dispose 出口（连带定语义），提前到会话进 store 前判要重排上游 `session/create` → 落 header → attach 的顺序。后果是可能留下一条「列得出来、但不在任何工作区 `sessionIds` 里」的会话。

## 七、不做与已知债

- 不实现 `workspace/list`：列表靠 `follow` 的 baseline。
- 不做「归属失败时回滚会话与 agent」（见「六、取舍」）。

## 八、开放问题

1. **`initializeDefault` 的归属**：本行自己实现是因为上游把它挂在会 `ctx.plugin(...)` 的那一行上；上游若把它挪进 `WorkspaceCommands`，这里应当删掉实现。
2. **`ui-conversation` 装上之后**：`DirectoryPickerNativeSlots` 整份删除、换回上游 `apply`——依赖「`conversation.hero` 的位置声明」这条前置，目前没有排期。
