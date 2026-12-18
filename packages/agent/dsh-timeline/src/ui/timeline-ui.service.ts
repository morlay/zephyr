// 上游 timeline 的浏览器半：右栏页签（任务树）+ 输入区进度 dock + 工具卡。
//
// 上游 `inject` 的七个名字由依赖表按上游名交给上游，理由同宿主半：给依赖边，不靠清单位置。
// **不装 `@deepseek-ai/dsh-client-ui-plugin-manager`**：那是插件市场页，本部署故意没有；
// 它在 timeline 里只是 `import type {}`（类型合并），运行期零边。缺它的唯一后果是本行的设置表单
// 无处可去（slot `plugins.bundle.config` 由那个页面声明），其余全在。
import * as TimelineClientPlugin from "@deepseek-ai/dsh-timeline/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { ClientConnection } from "@morlay/zephyr-app/ui";
import { SessionController } from "@morlay/dsh-session/endpoint";
import {
  ConfigForms,
  Locale,
  SidebarRight,
  SidebarRightTabs,
  Slots,
} from "@morlay/zephyr-ui/contract";

/** timeline 的浏览器半行。 */
@Injectable()
export class TimelineUi extends fromCordis(TimelineClientPlugin, {
  deps: {
    slots: Slots,
    locale: Locale,
    sidebarRightTabs: SidebarRightTabs,
    sidebarRight: SidebarRight,
    configForms: ConfigForms,
    connection: ClientConnection,
    sessions: SessionController,
  },
}) {}
