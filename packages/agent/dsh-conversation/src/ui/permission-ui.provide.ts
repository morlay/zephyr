import { provide } from "@morlay/zephyr";
import { PermissionPresetsEndpointClient } from "@morlay/dsh-permission/ui";
import { UiPermission } from "./ui-permission.service.ts";

/**
 * permission 的浏览器半：上游 UI 行（组件未导出，按转发方式挂载）。
 *
 * 客户端形态排在前：装载行扫到它才挂 `remote.permissionPresets`，而上游 `ui-permission-presets` 的
 * `apply` 里 `PermissionCatalogDirectory` 的构造就调 `.catalog()`——面没挂上时崩在离原因很远的读 `catalog`。
 */
export const providePermissionUi = provide([PermissionPresetsEndpointClient, UiPermission]);
