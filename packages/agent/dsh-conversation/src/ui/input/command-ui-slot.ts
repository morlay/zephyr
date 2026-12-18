// 命令 UI 行：装上游 `ui-commands` 的 client 半，让 `ctx.commandUi` 真的存在。
//
// 上游那一行做三件事（同一个 apply）：注册 `/` 的命令源（`inputTriggers.registerSource`）、
// 把宿主目录与客户端贡献合并成候选、把 `command-popup` 壳注册进 `conversation.input.overlay`。
// 三者同源，装整行即可——不拆成「服务壳 + 复刻注册」。
//
// **放在输入区这一组**：它 `static inject` 的头一项就是 `inputTriggers`，与 `InputTriggerSlot` 同源；
// 排在它后面（`InputTriggers` 的令牌由那一行提供）。
//
// 依赖表给在基类工厂上（`commandUiRow({ deps })`）：上游插件与 `fromCordis` 留在 command 域，
// 本行只声明自己这几项会话侧/框架的端口。
import { Injectable } from "@morlay/zephyr";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { commandUiRow } from "@morlay/dsh-command/ui";
import { SessionController } from "@morlay/dsh-conversation/contract";
import { InputTriggers } from "./input.token.ts";
import { Locale, Slots } from "@morlay/zephyr-ui/contract";

@Injectable()
export class CommandUiSlot extends commandUiRow({
  // 上游名 → 令牌：派生字段名就是上游名，`mount` 从派生字段算 deps。
  deps: {
    inputTriggers: InputTriggers,
    sessions: SessionController,
    remote: RemoteClient,
    locale: Locale,
    slots: Slots,
  },
}) {
  // 上游按 cordis 服务名读这几项（`ctx.locale` / `ctx.slots` / `ctx.get('inputTriggers')` /
  // `ctx.remote` / `ctx.remote.commands`）：依赖表按上游名把它交给上游，不走 cordis 的 inject 检查。
}
