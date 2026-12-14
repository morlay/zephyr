// dsh-setting 的**浏览器半**：只出跨端契约的客户端形态（宿主侧实现在 `src/server/`）。
//
// 装配面不按行拼：谁消费这一组，谁的装配函数就装这个类（装载行照它的契约挂 descriptor）。
export { SettingsEndpointClient } from "./settings.endpoint.client.ts";
