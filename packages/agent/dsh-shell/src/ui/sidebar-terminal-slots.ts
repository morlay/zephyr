// 右栏的「终端」标签（上游 `ui-sidebar-terminal`）。
//
// 它要的 `webTerminals` 由 `./web-terminals.service.ts` 建（契约在 `contract/web-terminals.contract.client.ts`）；
// 上游按 cordis 服务名读它，本行用 `derivedDep` 把该契约面的 `terminals` 交出去。
import * as UiSidebarTerminalPlugin from "@deepseek-ai/dsh-client-ui-sidebar-terminal/client";
import { Injectable } from "@morlay/zephyr";
import { derivedDep, fromCordis } from "@morlay/zephyr/compat";

import { WebTerminalsClient } from "@morlay/dsh-shell/contract";
import {
  Locale,
  ShortcutsClient,
  SidebarRight,
  SidebarRightTabs,
  Slots,
  ThemeClient,
} from "@morlay/zephyr-ui/contract";

@Injectable()
export class SidebarTerminalSlots extends fromCordis(UiSidebarTerminalPlugin, {
  // 上游名 → 声明：派生字段名就是上游名，`mount` 从派生字段算 deps。
  deps: {
    slots: Slots,
    locale: Locale,
    theme: ThemeClient,
    shortcuts: ShortcutsClient,
    // `SidebarRight` 现在有真面（`SidebarRightFace = Context["sidebarRight"]`），走注入。
    sidebarRight: SidebarRight,
    // `sidebarRightTabs` 有真面令牌（`SidebarRightTabsFace`），走注入。
    sidebarRightTabs: SidebarRightTabs,
    // 上游按 cordis 服务名读 `webTerminals`（要的是上游 `ClientTerminals` 实例）：从令牌面取 `.terminals` 交出去。
    webTerminals: derivedDep(WebTerminalsClient, (face) => face.terminals),
  },
}) {}
