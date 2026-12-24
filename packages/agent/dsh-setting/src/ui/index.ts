// dsh-setting 的**浏览器半**：只出跨端契约的客户端形态（宿主侧实现在 `src/server/`）。
//
// 装配面不按行拼：谁消费这一组，谁的装配函数就装这个类（装载行照它的契约挂 descriptor）。
export { CredentialsEndpointClient } from "./credentials.endpoint.client.ts";
export { ModelsEndpointClient } from "./models.endpoint.client.ts";
export { SettingsEndpointClient } from "./settings.endpoint.client.ts";
// 插槽位置定义（生成物：`src/ui/slots/`，按上游包分文件，`index.ts` 统一转出）。
export * from "./slots/index.ts";
