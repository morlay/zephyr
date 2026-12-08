// job 域的包根：后台任务注册表行 + headless 装配。
//
// 包根**不聚合** `./contract` / `./endpoint`：它同时转出服务实现，跨面转出会把宿主实现拖进前端
// bundle。契约走 `@morlay/dsh-job/contract`，远程面（组契约 / 端点名 / 请求响应形状）走
// `@morlay/dsh-job/endpoint`。
//
// **不转出 `server/` 面**：那是宿主半（`@morlay/dsh-job/server`）。包根若把它转出来，
// 包根就成了 `server/` 的转出口——而 `server/` 里的文件要反过来用根面的实现类，立刻成环。
export * from "./job-registry.service.ts";
export * from "./job-controller.service.ts";
export { provideJobIdleGuard } from "./job-idle-guard.provide.ts";
export { JobIdleGuard } from "./job-idle-guard.service.ts";
// 工具行（`job_list` / `job_output` / `job_kill`）：宿主能力服务（`fromCordis(<非端点契约>)`）住包根，
// `server/` 只放端点实现与 api 注册行。
export * from "./tool-jobs.service.ts";

// 上游 `@deepseek-ai/dsh-jobs` **一个值都不透传**：本包的注册表契约是自己的（`./contract` 的 `Jobs`），
// 远程面在 `./endpoint`。`JobId` 的品牌铸造在契约面（`contract/jobs.brand.ts` 出类型，值引上游包）。
