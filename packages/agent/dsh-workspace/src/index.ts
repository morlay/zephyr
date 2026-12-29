// workspace 域的包根：host 半的行（`remote.workspace` 的宿主实现与 wire 路由）。
//
// 包根**不聚合** `./contract` / `./endpoint`：跨面转出会把宿主实现拖进前端 bundle
// （契约走 `@morlay/dsh-workspace/contract`，远程面走 `@morlay/dsh-workspace/endpoint`）。
export * from "./directory-picker.service.ts";
// 上游 `Workspace` 的实现类：属 workspace 的面，下游从这里取（不直连上游）。
export { default as WorkspacePlugin } from "@deepseek-ai/dsh-workspace";

export * from "./workspace.service.ts";
// workspace 域的两件公共行：默认工作区（启动目录）与 follow 的帧来源。
export * from "./default-workspace.service.ts";
export * from "./workspace-broadcaster.service.ts";
// 宿主能力服务（`extends fromCordis(<非端点契约>, …)`）归包根；装配面仍从 `./server` 取同一个名字。
export * from "./workspace-files.face.ts";
export * from "./workspace-files.service.ts";
export * from "./directory-picker-controller.service.ts";
export * from "./workspace-remote.service.ts";
// 会话跟随的工作区环境：环境里主目录之外的目录由它注册成本会话的可写根（上游行，见该文件头）。
export * from "./session-environment.service.ts";
