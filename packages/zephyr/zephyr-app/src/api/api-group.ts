// api-group的基路径口径：`/api/{group}/{version}`。
//
// group 名与 version 是**显式**写的（不从包名派生）：同一包里可以有多个组，路径段与包名解耦。

/** `/api` 那一层的基路径（与 `ConnectionDefault` 的 `API_PREFIX` 同值）。 */
export const DEFAULT_API_BASE_PATH = "/api";

/** 一个 api-group的路径身份。 */
export interface ApiGroupRef {
  readonly group: string;
  readonly version: string;
}

const SEGMENT = /^[A-Za-z0-9._~-]+$/u;

/**
 * 校验并收下一个组的 group / version。
 * @param group - group 名（路径段）。
 * @param version - 版本（路径段，如 `v1`）。
 * @returns 同一个组身份。
 * @throws group 或 version 不能做路径段。
 */
export function apiGroupRefOf(group: string, version: string): ApiGroupRef {
  if (!SEGMENT.test(group)) {
    throw new Error('@ApiGroup: group 名 "' + group + '" 不能做路径段（只允许 [A-Za-z0-9._~-]）');
  }
  if (!SEGMENT.test(version)) {
    throw new Error('@ApiGroup: version "' + version + '" 不能做路径段（只允许 [A-Za-z0-9._~-]）');
  }
  return { group, version };
}

/**
 * 组内相对路径：`/{group}/{version}{resourcePath}`（不含 `/api`）。
 * @param apiGroup - 组身份。
 * @param resourcePath - 路由路径（以 `/` 开头，空串就是组前缀）。
 * @returns 组内路径。
 */
export function apiPathOf(apiGroup: ApiGroupRef, resourcePath = ""): string {
  return '/' + apiGroup.group + '/' + apiGroup.version + resourcePath;
}

/**
 * 端点完整路径：`{basePath}{group}/{version}{resourcePath}`。
 * @param basePath - 基路径（缺省 `/api`）。
 * @param apiGroup - 组身份。
 * @param resourcePath - 路由路径。
 * @returns 完整路径。
 */
export function endpointPathOf(
  basePath: string,
  apiGroup: ApiGroupRef,
  resourcePath = "",
): string {
  return basePath + apiPathOf(apiGroup, resourcePath);
}
