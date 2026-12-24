// 设置的**分节读口**：`settings.section` 位置里的条目就是分节注册表（条目 id 是分节 id）。
//
// 框架不认识具体分节：壳与侧栏入口都从这里读，谁都不写死分节 id 或位置键（位置键从生成物的位置类取）。
// 缺省分节（地址缺分节时落到的那个）也由这里给——路由行的规范化与侧栏设置入口共用它，**同一个排序口径**
// （按 `order` 升序，同序保持注册顺序）。
import {
  factoryKeyOf,
  slotKeyOf,
  type SlotsClient,
  LocaleDictionary,
  LocaleNamespace,
} from "@morlay/zephyr-ui/contract";
import {
  SettingsSectionSlot,
  SettingsSectionViewFactory,
} from "../slots/dsh-client-ui-settings.slots.ts";

/**
 * `settings.section` 位置的键（字面量：`SlotsClient.entries` / `subscribe` 的键域是窄联合，收不了 `string`）。
 *
 * 与生成物的位置类绑死在下面两行核对上：生成物改名 / 改键时模块加载就抛，不会等到运行期查不到位置。
 */
export const SETTINGS_SECTION_KEY = "settings.section";

/** `settings.section.view` 工厂的键（同上，按工厂类核对）。 */
export const SETTINGS_SECTION_VIEW_KEY = "settings.section.view";

if (slotKeyOf(SettingsSectionSlot) !== SETTINGS_SECTION_KEY)
  throw new Error("[settings] SettingsSectionSlot 的位置键与 SETTINGS_SECTION_KEY 不一致");
if (factoryKeyOf(SettingsSectionViewFactory) !== SETTINGS_SECTION_VIEW_KEY)
  throw new Error(
    "[settings] SettingsSectionViewFactory 的工厂键与 SETTINGS_SECTION_VIEW_KEY 不一致",
  );

/** 插件域的公共前缀（`/settings/plugin:*`：`plugin:list` 未选中、`plugin:<条目 id>` 内置条目、`plugin:<分组 id>:<条目 id>` 追加分组的一条）。 */
export const PLUGINS_DOMAIN_PREFIX = "plugin:";

/** 插件域的未选中值（直达时右侧是空态）。 */
export const PLUGINS_LIST_DOMAIN = "plugin:list";

/** 设置页壳的文案（`settings.page` 命名空间；壳私有，随 `SettingsPageSeat` 注册）。 */
const DICTS = {
  zh: {
    title: "设置",
    "section.missing": "没有这个设置分节",
    "page.missing": "这个地址没有设置页",
  },
  en: {
    title: "Settings",
    "section.missing": "No such settings section",
    "page.missing": "No settings page at this address",
  },
};

/** 设置页壳的字典类（数据在装饰器上；`SettingsPageSeat` 注册它并把 `t` 交给壳）。 */
@LocaleNamespace({ ns: "settings.page", locales: DICTS })
export class SettingsPageDictionary extends LocaleDictionary {}

/** 一条分节（导航项要的三样）。 */
export interface SettingsSectionRow {
  /** 分节 id（条目身份，也是地址里那一段参数的值）。 */
  readonly id: string;
  /** 导航上显示的名字（注册项的 `label`，缺省用 id）。 */
  readonly label: string;
  /** 排序（升序，缺省 0；同序保持注册顺序）。 */
  readonly order: number;
}

/**
 * 分节清单（按 `order` 升序）。
 * @param slots - `slots` 契约面。
 * @returns 分节清单。
 */
export function settingsSectionsOf(
  slots: Pick<SlotsClient, "entries">,
): readonly SettingsSectionRow[] {
  return slots
    .entries(SETTINGS_SECTION_KEY)
    .flatMap((entry) => {
      const id = entry.options.id;
      if (id === undefined) return [];
      const label = entry.options.label;
      const text = typeof label === "function" ? label() : (label ?? id);
      return [{ id, label: text, order: entry.options.order ?? 0 }];
    })
    .toSorted((left, right) => left.order - right.order);
}

/**
 * 缺省分节：注册表里第一个分节（按 `order` 排的那个）。
 * @param slots - `slots` 契约面。
 * @returns 分节 id；还没有任何分节时是 `undefined`。
 */
export function defaultSettingsSection(slots: Pick<SlotsClient, "entries">): string | undefined {
  return settingsSectionsOf(slots)[0]?.id;
}
