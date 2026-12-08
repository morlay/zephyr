// 契约在契约面（`@morlay/zephyr-app/contract`）：路由形状跟 `WebServer` 一起住那边——契约面只许引契约面。
export {
  WebServer,
  type HttpHost,
  type RegisteredRoute,
  type WebRoute,
  type WebUpgradeRoute,
  WebStartup,
  type WebStartupConfig,
  type WebStartupValues,
} from "@morlay/zephyr-app/contract";
export * from "./web-startup.service.ts";
export * from "./provide.ts";
export * from "./web-server.service.ts";
export * from "./web-runtime.service.ts";
