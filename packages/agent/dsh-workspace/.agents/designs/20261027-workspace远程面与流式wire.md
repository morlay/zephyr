# workspace 远程面与流式 wire

状态：已实现——`workspace/follow` 的流式帧、命令的增量广播、两组的客户端形态与 `directoryPicker/*` 的宿主机能都是当前形态。
上行：[能力层](../../../.agents/designs/20261113-能力层.md)
关联：[能力层](../../../.agents/designs/20261113-能力层.md)（`WorkspaceRegistry` / `DirectoryPickerBackend` 两条接缝） · [新会话归属工作区](./20261027-新会话归属工作区.md) · [对话域边界与交付物归属](../../../dsh-conversation/.agents/designs/20261109-对话域边界与交付物归属.md) · 根 [浏览器半怎么写](../../../../../.agents/standards/UI_MODULE.md)

## 背景与问题

工作区域的列表要随命令增量更新，而上游的 feed 在本装配里收不到事件——要定 wire 形态与两端归属。约束：不装上游 `WorkspaceController` 那一行，准入归装配面的 remote-access 插件。范围：`remote.workspace` 这一组的 wire 形态与两端归属：宿主行注册哪些端点、增量从哪来、客户端怎么接、目录选择的宿主机能在哪（界面两行在 `dsh-conversation`）。非目标：会话组的 wire（home 在[对话域边界与交付物归属](../../../dsh-conversation/.agents/designs/20261109-对话域边界与交付物归属.md)）；新会话的归属规则（[新会话归属工作区](./20261027-新会话归属工作区.md)）；框架层的 `Remote` / `$stream` 实现（home 在 `packages/zephyr/zephyr-app`）。

## 现状事实

1. **宿主注册的端点**（`packages/agent/dsh-workspace/src/server/workspace.endpoint.ts`）：`workspace/follow` 走 `handlers.registerStream`；unary 十条——`create` / `rename` / `delete` / `insertBefore` / `insertSessionBefore` / `archiveSession` / `unarchiveSession` / `pinSession` / `unpinSession` / `initializeDefault`。unary 结果统一包成 `RemoteResult`，流式帧本身即业务值。
2. **帧的判别式**（客户端按 `type` 分支）：`baseline` / `replace` / `upsert` / `remove` / `order` / `archived` / `pinned`（`src/ui/workspace-controller.service.ts`）。
3. **客户端绑定**：两组的 descriptor 由各自的客户端形态在 `onInit` 里 `$mount`（`src/ui/workspace.endpoint.client.ts` / `workspace-files.endpoint.client.ts`，没有额外的 binding 行）；控制器注入读口 `RemoteGroupFaces`，`requireNow(WorkspaceEndpoint, workspaceRemoteOf)` 取面再开流（`src/ui/workspace-controller.service.ts`）。
4. **流式接缝**：`Remote.$stream` 用上游 `RemoteStream`（`{ name, open, ended }`），逐帧带 `generation`，换代时重发基线。
5. **目录选择的两半**：宿主侧是 `src/server/directory-picker.endpoint.ts`（`directoryPicker/*`，转发到上游 `DirectoryPickerBackend`）；界面那三处保护（稳定的 `pick` 引用、`pending` 单飞、取消后 300ms 去抖）在 `dsh-conversation` 的 `src/ui/shell/directory-picker-native-slots.ts`。
6. **失败也是裸值协议**：`directoryPicker/pick` 成功回裸路径、取消回裸 `null`；native 不服务的动词（如 `directoryPicker/list`）**抛**带 `code` 的结构化错误 `directory-picker/unavailable`，不是 `{ ok: false }`。
7. **准入不在本包**：`workspace/*` 的调用准入由装配面装的上游 remote-access 插件判定（`provideRemoteAccess()`，实现在 `packages/zephyr/zephyr-app/src/remote-access.service.ts`）；`WorkspaceControllerRow` 不接触它，也没有 `{ allows: true }` 这类常量。
8. **品牌铸造在契约面**：`@morlay/dsh-workspace/contract` 以**值**导出 `WorkspaceId` 工厂（本地一行纯 cast）。上游把工厂放在宿主包根上（`types` 子路径的文件头写明「Types only」），按值转出会给契约面收一条到宿主根的运行期边；扩展层只认 contract / testing / endpoint 三个面。品牌铸造没有领域逻辑（`@deepseek-ai/dsh-brand` 的约定：独立副本产出的值可互换），所以复制那一行 cast，类型仍来自上游 `types`。
9. **契约与守卫的落点**：`WorkspaceController` 的契约在 `src/contract/workspace-controller.contract.ts`，wire 在 `src/endpoint/workspace.endpoint.ts`，`ui/` 只放客户端形态与组件；`src/contract/*` 是生成物（`just audit` 的「契约 / 端点面只许生成物」项）；说明符定档（`@morlay/zephyr` 包根 / `/compat` / `/contract`）见[本层如何写](../../../.agents/standards/HOW_TO_WRITE.md)。

## 设计与边界

1. **列表数据面**：本行只注册 `workspace/follow`（流），不注册 `workspace/list`。理由：baseline 之后还有 upsert / remove / order / archived / pinned 五种增量，unary 列表表达不了。
2. **增量从哪来**：由命令的返回值折成帧广播（`WorkspaceBroadcaster`），不订阅上游 `domain/changed`。理由：`StorageDomain` 与本行是两个兄弟作用域，cordis 事件不跨兄弟传播，订阅到的流只有 baseline。
3. **命令逻辑复用谁**：复用上游 `WorkspaceCommands`（只读 `ctx.workspaceRegistry`），不装上游 `WorkspaceController` 那一行。理由：那一行构造里 `ctx.plugin(DirectoryPickerController)`，子插件注册在作用域里一律报错。
4. **`initializeDefault` 谁实现**：本行实现（目录策略仍用上游 `defaultWorkspaceDirectory`，建不建由注册表判定）。理由：上游把它放在 `WorkspaceController` 上，同第 3 条。
5. **客户端状态机**：用上游 `ClientWorkspaceModel`，本仓只接流与转命令。理由：它已经处理「unary 回声与流帧的先后」「removed id 不复活」这类竞态。
6. **目录选择的界面行不在本包**：`ui-workspace` / `ui-directory-picker-native` 的适配归 `@morlay/dsh-conversation` 的 `src/ui/shell/directory-picker-native-slots.ts`。理由：上游那个 `apply` 要把两个洞绑成一个事务，而 `conversation.hero` 的位置属上游 `ui-conversation`（本装配没装）；本包只出宿主侧的两个 capability。

```mermaid
flowchart LR
  subgraph 宿主半
    WCR["WorkspaceControllerRow<br/>workspace/* wire"]
    BC["WorkspaceBroadcaster<br/>活跃 follow 流"]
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
  DPH --> DPB
  WCC -->|follow 流| WCR
  WCC --> MODEL
```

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

1. **宿主行 `WorkspaceControllerRow`** 拥有：`workspace/*` 的 wire 注册、命令结果 → 增量帧的换算、`initializeDefault` 的语义；不拥有：工作区状态机（在 `WorkspaceRegistry`）、会话内容、界面、新会话归属（在[新会话归属工作区](./20261027-新会话归属工作区.md)）；依赖方向：依赖上游 `WorkspaceCommands` 与 `WorkspaceRegistry` 契约，不依赖 `dsh-conversation` 或装配层；接缝：`workspace/follow`（流）+ 十条 unary。
2. **`WorkspaceBroadcaster`** 拥有：活跃 follow 流的登记与帧派发；不拥有：帧的业务含义（由命令方与归属行给）；依赖方向：被 `WorkspaceControllerRow` 与归属行调用，包内两个消费者、不立契约；接缝：无（包内实现）。
3. **客户端 `WorkspaceControllerDefault`** 拥有：接流、把帧交给 `ClientWorkspaceModel`、把命令转过去；不拥有：状态合并与快照缓存；依赖方向：依赖上游 `ClientWorkspaceModel` 与本包客户端形态，不依赖宿主半；接缝：`RemoteGroupFaces` 读口 + `workspace/follow`。
4. **`DirectoryPickerHost`** 拥有：`directoryPicker/*` 端点与到上游 `DirectoryPickerBackend` 的转发、失败用带 `code` 的结构化错误；不拥有：对话框与界面两行（在 `dsh-conversation`）；依赖方向：依赖 `DirectoryPickerBackend` 契约与上游能力，不依赖界面；接缝：`directoryPicker/pick` 的裸值协议。

## 接口与契约

1. **宿主侧对外只有 wire**：组名 `workspace`（与 `directoryPicker`）+ 方法名 + `RemoteResult`；`workspace/follow` 是流，帧按 `type` 分支；unary 结果包 `RemoteResult`。
2. **客户端对外只有两条**：`$mount` 该组、经读口 `RemoteGroupFaces` 拿到面之后再开 `follow`；装配面拿到的是 `provideWorkspaceUi()` 一份清单，客户端形态排在控制器前（控制器 `inject` 读口）。
3. **失败协议**：`directoryPicker/pick` 成功回裸路径、取消回裸 `null`；不服务的动词抛带 `code` 的结构化错误（`directory-picker/unavailable`）。
4. **顺序约束**：客户端形态先 `$mount`、控制器后装（读口先有面可取）；`WorkspaceBroadcaster` 先于 `WorkspaceControllerRow` 与归属行。

契约变更：无。

## 行为与边界

1. **取消**：客户端 abort 自己的 `AbortController`（行 dispose 时），宿主侧 `follow` 随 signal 收尾；取消不发终帧。
2. **顺序**：控制器依赖客户端形态先装（`$mount` 完成之后读口才有面可取）。
3. **重发**：连接换代时 `Remote.$stream` 重发基线，`ClientWorkspaceModel` 以 `replace` 帧对齐。

## 验收与验证

1. `follow` 首帧是 registry 的 baseline，取消即收尾。
2. 命令落 registry，且活跃流收到增量：`workspace/create` 回 `WorkspaceValue`，create 之后活跃 follow 流收到 upsert 帧。
3. 客户端把 baseline 与增量合进 store、把命令转成 `RemoteResult`：首帧 baseline 写进 store、upsert 合并进 store、create 走 `remote.workspace.create`。
4. `directoryPicker/pick` 转发到 native capability，取消也是成功，非 native 动词抛结构化错误。
5. `src/ui` 不引框架宿主包根（含纯类型）：`just audit` 的面边界判据绿。

## 取舍

1. **自己写一份 workspace 状态机**：否掉——`ClientWorkspaceModel` 已处理 unary 回声与流帧的先后、removed id 不复活；抄一份要连测试一起抄。
2. **用上游 `WorkspaceController.follow`**：否掉——它的 feed 订阅 `domain/changed`，跨兄弟作用域收不到事件，流只会有 baseline（页面表现为「建了工作区，列表不出现」）。
3. **自己装上游 `ui-workspace` / `ui-directory-picker-native` 的 `apply`**：否掉——那两行要跨域 UI 上下文（`uiSession` / `uiWorkspace`），属会话界面大组装。
4. **在本行里塞 `remoteAccess: { allows: true }` 这类常量**：否掉——准入是框架行的事，写在业务行里等于把「谁允许访问」变成工作区域的决定。
5. **为框架包引业务 namespace**：否掉——客户端绑定留在业务包的 `./ui` 出口，框架只提供 `Remote` 接缝。
6. **只留一半（只要宿主行，或只要客户端控制器）**：否掉——删掉宿主行，`follow` 的增量要在每个装配点重写（上游的 feed 在本装配里收不到事件）；删掉客户端控制器，`ClientWorkspaceModel` 的接流与命令转发要在每个页面重做。两者都有深度。

## 风险、已知限制与未决问题

1. **未决问题：`initializeDefault` 的归属**：本行自己实现是因为上游把它挂在会 `ctx.plugin(...)` 的那一行上；上游若把它挪进 `WorkspaceCommands`，这里应当删掉实现。由本包 owner 跟上游同步时核对。
2. **未决问题：`ui-conversation` 装上之后**：`DirectoryPickerNativeSlots` 整份删除、换回上游 `apply`——依赖「`conversation.hero` 的位置声明」这条前置，目前没有排期。由本包 owner 与 `dsh-conversation` 定。
