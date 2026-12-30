# @morlay/dsh-workspace

工作区与会话的绑定：注册表、目录选择、变更广播，外加浏览器侧的工作区面（侧栏文件、上下文菜单、目录选择器）。

## 安装

```sh
pnpm add @morlay/dsh-workspace
```

## 快速上手

```ts
// 宿主半：注册表 + 目录选择 backend + workspace / workspaceFiles 两组端点（一份清单）
import { bootstrapApplication } from "@morlay/zephyr";
import { provideWorkspaceServer } from "@morlay/dsh-workspace/server";

await bootstrapApplication({ providers: [...provideWorkspaceServer()] });
```

```ts
// 浏览器半：四组端点客户端 + workspaces 数据面 + 侧栏「文件夹」标签
import { bootstrapClient } from "@morlay/zephyr-app/ui";
import { provideWorkspaceUi } from "@morlay/dsh-workspace/ui";

await bootstrapClient({ providers: [...provideWorkspaceUi()] });
```

## 配置

- **起始目录** _`AppEnv.defaultWorkingDirectory`_：「新会话的目录」只从这里读——`DefaultWorkspace` 把它登记成默认工作区，`SessionWorkspaceHost.attachCreated` 在会话没带 cwd 时用它；本包不读进程 cwd。
- **会话归组** _自动_：新会话进入存储时按「已在某个工作区就保持原归属，否则按会话 cwd 挂到已注册工作区」归属并广播 `upsert`（派生出的子会话 cwd 继承源会话，落源会话那一组；`subagent` 的会话不归属）；不推帧侧栏就把会话显示成「未分组」。
- **环境目录授权** _自动_：会话跟随的工作区环境里，主目录之外的目录（编辑工作区时添加的文件夹）在下一个 turn 起点经 `sandboxPolicy.registerWritableRoot` 注册成该会话的可写根——写面直接放行，不必逐次授权；目录不可用（缺、经符号链接、在主目录里）就跳过。

## 对外入口

1. `.`（包根）：宿主侧的行与实现类（`Workspace` / `DefaultWorkspace` / `WorkspaceBroadcaster` / `WorkspaceRemoteHost` / `SessionWorkspaceHost` / `DirectoryPickerNative` / `SessionEnvironment`）。
2. `./server`：`provideWorkspaceServer()`（唯一入口；只要注册表用 `without(WorkspaceFilesDefault, WorkspaceFilesEndpointRow, DesktopFilesEndpointRow)`）。
3. `./ui`：`provideWorkspaceUi()`。
4. `./endpoint`：四组远端——`workspace` / `workspaceFiles` / `desktopFiles` / `directoryPicker`，外加契约 `WorkspaceController`（服务名 `workspaces`）。
5. `./contract`：契约面（`WorkspaceRegistry` / `WorkspaceFiles` / `DirectoryPicker` / `DirectoryPickerController` / `WorkspaceId`）。
6. `./testing`：测试夹具。

要会话界面上下文的那两行（侧栏工作区骨架）住在 `@morlay/dsh-conversation/ui`，不在本包。

## 兼容性与要求

- 上游：`dsh >= 0.4.1-alpha.1 < 0.4.2`（`engines`）。
- 宿主半要 `AppEnv` 与沙箱域的 `sandboxPolicy`；`SessionEnvironment`（上游 `dsh-session-environment`）还要 `agents` / `fs` / `sessionProjections` / `systemPrompt`，工作区注册表是可选的；`provideWorkspaceServer()` 要排在会话控制器的宿主行之前。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
