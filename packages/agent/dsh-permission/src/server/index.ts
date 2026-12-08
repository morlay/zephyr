// permission 的宿主半（`@morlay/dsh-permission/server`）：把两组远端契约接到本包的契约服务上。
//
// 浏览器侧（上游 `ui-user-questions` / `ui-permission-presets`）按 descriptor 调
// `remote.<group>.<method>`；这里注册同名组，mux 才能把帧路由进来。
export * from "./user-questions.endpoint.ts";
export * from "./permission-presets.endpoint.ts";
// `cuaAccess` 组的宿主行（应用级授权）：本仓没有上游承载者，装上它是为了「有行 + 显式报错」，不是 404。
export * from "./cua-access.endpoint.ts";
// `ToolAskUser` 是宿主能力服务（`extends fromCordis(<非端点契约>)`）：按面的规矩归包根，装配面仍从这里取。
export * from "../tool-ask-user.service.ts";
export {
  provideAskUserTool,
  providePermission,
  providePermissionFor,
} from "./permission.provide.ts";
