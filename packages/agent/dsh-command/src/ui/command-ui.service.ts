// 上游 ui-commands client 半的**适配基类工厂**（上游归 command 域）。
//
// 上游那一行做三件事（同一个 apply）：注册命令源、把宿主目录与客户端贡献合并成候选、
// 把 command-popup 壳注册进会话输入区的 overlay。三者同源，装整行即可。
//
// 宿主侧（会话界面）的输入区行用本工厂给依赖表（它要 inputTriggers / sessions 这些**会话域**
// 的端口）：上游插件与 `fromCordis` 只留在本包，别的域不再直连 @deepseek-ai/dsh-client-ui-commands。
import * as UiCommandsPlugin from "@deepseek-ai/dsh-client-ui-commands/client";
import {
  fromCordis,
  type AdaptedClass,
  type AdaptedDeps,
  type AdaptedOptions,
} from "@morlay/zephyr/compat";
import { CommandUiClient } from "@morlay/dsh-command/contract";

/**
 * 命令 UI 行的基类工厂：`mount` 由基类给出，依赖表（上游名 → 令牌）由调用方声明。
 * @param options - 依赖表。
 * @returns 可以 `extends` 的适配行基类。
 */
export function commandUiRow<D extends AdaptedDeps = AdaptedDeps>(
  options?: AdaptedOptions<D>,
): AdaptedClass<typeof CommandUiClient, unknown, D> {
  // 返回类型不带上游实例类型（`unknown`）：调用方的导出类不该把上游包的实例类型写进声明。
  return fromCordis(CommandUiClient, UiCommandsPlugin, options);
}
