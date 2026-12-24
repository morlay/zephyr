// 设置页「插件」分节的字典（命名空间 `settings.plugins`：壳与分节私有）。
import { LocaleDictionary, LocaleNamespace } from "@morlay/zephyr-ui/contract";

/** 字典命名空间。 */
export const PLUGINS_NS = "settings.plugins";

/** 中英文案（本分节私有；随 `SettingsPluginsSectionRow` 注册）。 */
export const PLUGINS_DICTS = {
  zh: {
    nav: "插件",
    title: "插件",
    builtin: "内置",
    connectors: "连接器",
    search: "搜索插件名称",
    empty: "没有匹配的插件",
    "detail.empty": "管理和配置你的插件",
    "detail.hint": "在这里配置官方插件，安装和管理其他插件",
  },
  en: {
    nav: "Plugins",
    title: "Plugins",
    builtin: "Built-in",
    connectors: "Connectors",
    search: "Search plugins",
    empty: "No matching plugins",
    "detail.empty": "Manage and configure your plugins",
    "detail.hint": "Configure official plugins here, and install and manage others",
  },
} as const;

/** 字典键域。 */
export type PluginsKey = keyof typeof PLUGINS_DICTS.zh;

/** 字典类（`settings.plugins`；分节组件经注入面拿它的 `t`，不进上游 `LocaleNamespaceMap`）。 */
@LocaleNamespace({ ns: PLUGINS_NS, locales: PLUGINS_DICTS })
export class PluginsDictionary extends LocaleDictionary<PluginsKey> {}
