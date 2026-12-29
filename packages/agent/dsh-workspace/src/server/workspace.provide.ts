import { provide } from "@morlay/zephyr";
import { DefaultWorkspace } from "@morlay/dsh-workspace";
import { DirectoryPickerNative } from "@morlay/dsh-workspace";
import { SessionWorkspaceHost } from "./session-workspace.host.ts";
import { SessionWorkspaceAttach } from "./session-workspace-attach.ts";
import { WorkspaceBroadcaster } from "@morlay/dsh-workspace";
import { WorkspaceControllerRow } from "./workspace.endpoint.ts";
import { WorkspaceFilesDefault } from "@morlay/dsh-workspace";
import { SessionEnvironment } from "@morlay/dsh-workspace";
import { DesktopFilesEndpointRow } from "./desktop-files.endpoint.ts";
import { WorkspaceFilesEndpointRow } from "./workspace-files.endpoint.ts";
import { WorkspaceRemoteHost } from "@morlay/dsh-workspace";
import { Workspace } from "@morlay/dsh-workspace";

/**
 * 工作区域的**唯一装配入口**（宿主半）：注册表 + 目录选择 backend + `workspace` / `directoryPicker`
 * 三个 remote 组的宿主行 + `workspaceFiles` / `desktopFiles` 两个面。
 *
 * 顺序有意义：`WorkspaceFiles` 构造里 `ctx.plugin(DesktopFiles, config)` 才发布 `desktopFiles` 服务，
 * 所以那三个端点行排在它后面；`WorkspaceRemoteHost`（上游 `WorkspaceController`）自己装
 * `directoryPicker` 那一组，清单里不再有单独的 controller / endpoint 行（同名服务重复注册会抛）。
 *
 * 只要注册表、不要文件面的部署用 `without(WorkspaceFilesDefault, WorkspaceFilesEndpointRow,
 * DesktopFilesEndpointRow)` 剔掉那一段。
 *
 * `WorkspaceRemoteHost` 是宿主能力服务（行本体在包根 `src/workspace-remote.service.ts`）：装配清单按名字取它，
 * 与它住哪一面无关。
 */
export const provideWorkspaceServer = provide([
  Workspace,
  // 目录选择的 backend（上游 `NativeDirectoryPicker` 的 `directoryPicker` 服务）：上游
  // `WorkspaceController` 内部装的 `DirectoryPickerController` 读它。
  DirectoryPickerNative,
  // `remote.workspace` 的宿主面：上游 `WorkspaceController`（`static inject` 要 `remoteAccess` /
  // `typert` / `workspaceRegistry`）。
  WorkspaceRemoteHost,
  // `workspace/follow` 的帧来源：自研端点行（`WorkspaceControllerRow`）用；上游 `follow` 自带
  // `WorkspaceFeed`，不读它。
  WorkspaceBroadcaster,
  WorkspaceControllerRow,
  // 「新会话归属到哪个 workspace」的接缝实现（归属语义 + 广播），以及它的 `session/created` 触发行：
  // 触发行必需注入 `SessionWorkspace`（缺提供者装配期报错）。
  SessionWorkspaceHost,
  SessionWorkspaceAttach,
  // 工作区环境的目录授权：会话跟随的默认环境里，主目录之外的目录（添加 / 编辑工作区文件夹）在下一个
  // turn 起点经 `ctx.sandboxPolicy.registerWritableRoot` 注册成这个会话的可写根；缺这一行，新加的
  // 文件夹每次写都要再走一次授权。它按 `ctx.get("workspaceRegistry")` 读注册表，排在 `Workspace` 之后。
  SessionEnvironment,
  // 默认工作区 = 启动目录（幂等）。会话创建只认已注册的工作区，这一步是"至少有一个可选"的来源。
  DefaultWorkspace,
  // 文件面：「装上游」与「接 wire」是两行，`desktopFiles` 的那一行必须排在 `WorkspaceFilesDefault` 之后。
  // 要喂给上游的 `sandboxPolicy` 来自沙箱域——依赖方向是 `workspace → sandbox` 单向。
  WorkspaceFilesDefault,
  WorkspaceFilesEndpointRow,
  DesktopFilesEndpointRow,
]);
