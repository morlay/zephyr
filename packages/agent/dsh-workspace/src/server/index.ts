// dsh-workspace 的**宿主半**：宿主机面的装配函数 + wire 端点实现。
export { provideWorkspaceServer } from "./workspace.provide.ts";
// 宿主行的实现（同进程端口）：装配函数之外的用法（用例装配一份最小宿主、别的域拼自己的清单）从这里取，
// 与 `session-rdb/server` 出 `SessionAgentControlDefault` 同一个口径。
export { SessionWorkspaceHost } from "./session-workspace.host.ts";
export { SessionWorkspaceAttach } from "./session-workspace-attach.ts";
export { WorkspaceBroadcaster } from "@morlay/dsh-workspace";
export {
  WorkspaceFilesPlugin,
  type WorkspaceByteRange,
  type WorkspaceByteReadOptions,
  type WorkspaceFileRange,
  type WorkspaceFileScope,
  type WorkspaceFileWatchFrame,
} from "@morlay/dsh-workspace";

// `remote.workspaceFiles` 的宿主行已并进 `provideWorkspaceServer()`（一个入口）。
// `WorkspaceFilesDefault` 是宿主能力服务，行本体在包根（`@morlay/dsh-workspace`）：装配面仍从
// `./server` 取同一个名字，所以这里转出。
export { WorkspaceFilesDefault } from "@morlay/dsh-workspace";
// 文件面的两条 wire 行也出口：只要注册表的装配按类剔除（`without(…, …)`）。
export { DesktopFilesEndpointRow } from "./desktop-files.endpoint.ts";
export { WorkspaceFilesEndpointRow } from "./workspace-files.endpoint.ts";
