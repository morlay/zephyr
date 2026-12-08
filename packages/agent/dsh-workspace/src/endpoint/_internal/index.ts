// **手写物的转出口**（人维护，不在生成清单里）。
//
// 端点面只有生成物 + 这里：生成器产不出下面这两份——
//   - `workspace-controller.ts`：浏览器侧的 `WorkspaceController` 令牌（上游注册名 `workspaces`）。
//     成员来自上游 `IWorkspaces` 的 client 面，但它要**显式令牌名**、成员按方法声明（属性形态会与
//     实现类的 `async` 方法撞 TS2425）——生成器的端点渲染是「组 + 方法描述符」，给不出这份客户端契约类。
//   - `group-names.ts`：`workspaceFilesGroupName()` / `directoryPickerGroupName()` 是
//     `groupNameOf(契约类)` 的一行包装，生成器不产取值面（deps 键与按名等命名空间都按它取）。
//     面收口（b209c4b6）时它们被删而不是搬，dsh-conversation 的 ui 全断（4 处 import）。
export * from "./group-names.ts";
export * from "./workspace-controller.ts";
