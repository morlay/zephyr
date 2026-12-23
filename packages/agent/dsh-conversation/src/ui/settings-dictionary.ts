// 设置面的字典类（`settings` 命名空间，上游 `ui-settings-general` 的 shell chrome 与通用分节文案）。
//
// 两件事分开写：字典**数据**（八语言）由内容重放行 `SettingsContentSlots` 经 `LocaleRegistrar` 注册；
// 字典**令牌**（`inject(SettingsDictionary)` 得 `.t`）由 `provideSettingUi()` 的清单给。入口座位
// `SettingsEntrySeat` 注入的是这个令牌——依赖写在声明处，不靠「同一清单里兄弟行顺手把字典注册进 locale 服务」。
import type { SettingsKey } from "@deepseek-ai/dsh-client-ui-settings-general/src/client/locales.ts";
import { LocaleDictionary, LocaleNamespace } from "@morlay/zephyr-ui/contract";

/** 字典命名空间 `settings`（键域取上游 `ui-settings-general` 的那份文案键）。 */
@LocaleNamespace({ ns: "settings" })
export class SettingsDictionary extends LocaleDictionary<SettingsKey> {}
