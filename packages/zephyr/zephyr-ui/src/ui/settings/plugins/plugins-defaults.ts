// 「插件」分节用到的位置键：从生成物的位置类取（生成物改名 / 改键时模块加载就抛，不等到运行期查不到位置）。
import { slotKeyOf } from "@morlay/zephyr-ui/contract";
import {
  PluginsItemControlSlot,
  PluginsItemPreviewSlot,
  PluginsItemSlot,
} from "../../slots/dsh-client-ui-plugin-manager.slots.ts";

/** `plugins.item` 位置的键（内置配置卡片注册在这一格）。 */
export const PLUGINS_ITEM_KEY = "plugins.item";
/** `plugins.item.preview` 位置的键（卡片预览，keyed）。 */
export const PLUGINS_ITEM_PREVIEW_KEY = "plugins.item.preview";
/** `plugins.item.control` 位置的键（卡片控件，keyed）。 */
export const PLUGINS_ITEM_CONTROL_KEY = "plugins.item.control";

if (slotKeyOf(PluginsItemSlot) !== PLUGINS_ITEM_KEY)
  throw new Error("[plugins] PluginsItemSlot 的位置键与 PLUGINS_ITEM_KEY 不一致");
if (slotKeyOf(PluginsItemPreviewSlot) !== PLUGINS_ITEM_PREVIEW_KEY)
  throw new Error("[plugins] PluginsItemPreviewSlot 的位置键与 PLUGINS_ITEM_PREVIEW_KEY 不一致");
if (slotKeyOf(PluginsItemControlSlot) !== PLUGINS_ITEM_CONTROL_KEY)
  throw new Error("[plugins] PluginsItemControlSlot 的位置键与 PLUGINS_ITEM_CONTROL_KEY 不一致");
