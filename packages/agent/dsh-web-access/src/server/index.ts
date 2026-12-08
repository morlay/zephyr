// dsh-web-access 的**宿主半**：宿主机面的装配函数 + wire 端点实现。
export { provideToolWeb } from "./tool-web.provide.ts";
export { provideWebAccess } from "./web.provide.ts";
// `web` 组的宿主行：装配函数之外的用法（用例装一份最小宿主）从这里取。
export { WebEndpointRow } from "./web.endpoint.ts";
