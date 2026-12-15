// dsh-permission 的**浏览器半**：两个组的客户端形态（宿主侧实现在 `src/server/`）。
//
// 装配面不按行拼：权限面装 `PermissionPresetsEndpointClient`，用户提问的位置装
// `UserQuestionsEndpointClient`——装载行照它们的契约挂上游那份 descriptor。
export { PermissionPresetsEndpointClient } from "./permission-presets.endpoint.client.ts";
export { UserQuestionsEndpointClient } from "./user-questions.endpoint.client.ts";
// 插槽位置定义（生成物：`src/ui/slots/`，按上游包分文件，`index.ts` 统一转出）。
export * from "./slots/index.ts";
