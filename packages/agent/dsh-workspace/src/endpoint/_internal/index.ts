// **手写物的转出口**（人维护，不在生成清单里）。
//
// 端点面只有生成物 + 这里：
//   - `group-names.ts`：`workspaceFilesGroupName()` / `desktopFilesGroupName()` / `directoryPickerGroupName()` 是
//     `groupNameOf(契约类)` 的一行包装，生成器不产取值面（deps 键与按名等命名空间都按它取）。
//     面收口（b209c4b6）时它们被删而不是搬，dsh-conversation 的 ui 全断（4 处 import）。
//
// **浏览器侧的 `workspaces` 契约不再是手写的**：它要投影的上游服务就是 `api/workspace-controller` 的
// client 面 `IWorkspaces`，生成物 `WorkspacesClient`（`src/contract/workspaces.contract.client.ts`，
// 注册名 `workspaces`）已经把它整个投影出来（成员面按方法、令牌名上游同名），手写那份是第二份投影。
export * from "./group-names.ts";
