// 宿主半的装配入口：`RemoteHandlers` 的执行面装载（`registerRemoteGroup`）。
//
// 客户端半的入口在 `ui/remote-groups.client.ts`（`provideClientRemoteGroups`）——面不同，清单也分开写。
import { provide } from "@morlay/zephyr";
import { RemoteGroupsHost } from "./remote-groups.host.ts";

export const provideRemoteGroups = provide([RemoteGroupsHost]);
