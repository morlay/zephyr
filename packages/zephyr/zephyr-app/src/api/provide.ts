import { provide } from "@morlay/zephyr";
import { ApiRouterDefault } from "./api-router.service.ts";

/**
 * api-group的装配行：装默认载体（路由表 + 每组 openapi.json 现算）。
 *
 * `ConnectionDefault` 以 `inject.optional(ApiRouter)` 读它：不装这一行的装配行为与今天一致。
 */
export const provideApiGroups = provide([ApiRouterDefault]);
