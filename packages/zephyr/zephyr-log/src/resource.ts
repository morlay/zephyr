// resource：进程级事实（服务名、部署形态、pid）与装配给的平台事实。
//
// **机制不读平台事实**（不 import 任何 `node:*`）：`host.name` 这类由装配经 `resource` 并进来，
// 否则同一份实现就没法在浏览器里复用。
import type { LogResource } from "./exporter.ts";
import { envOf } from "./format.ts";

/** resource 的配置。 */
export interface ResourceConfig {
  /** `resource["service.name"]`（缺省 `zephyr`）。 */
  readonly serviceName?: string;
  /** `resource["service.version"]`：给了才写。 */
  readonly serviceVersion?: string;
  /** 装配给的平台事实（`host.name` 之类）：同键覆盖缺省值。 */
  readonly resource?: LogResource;
}

/**
 * 进程 id（浏览器里没有 `process`：那就不写这一格）。
 * @returns pid，或 `undefined`。
 */
function pidOf(): number | undefined {
  return typeof process === "undefined" ? undefined : process.pid;
}

/**
 * 一份 resource：服务身份 + 部署形态 + pid，再并上装配给的平台事实。
 * @param config - 装配给的覆盖。
 * @returns 扁平表。
 */
export function resourceOf(config: ResourceConfig = {}): LogResource {
  const pid = pidOf();
  return {
    "service.name": config.serviceName ?? "zephyr",
    ...(config.serviceVersion === undefined ? {} : { "service.version": config.serviceVersion }),
    // 环境是**部署形态**：production 之外的构建（含 dev 运行时）都按 dev 记。
    "deployment.environment.name": envOf()["NODE_ENV"] === "production" ? "prod" : "dev",
    ...(pid === undefined ? {} : { "process.pid": pid }),
    ...config.resource,
  };
}
