// 设置页右栏的插件详情：域选中的内置条目（`plugins.item` 的 `view: 'page'`）、追加分组的一条，或空态。
import { useCallback, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import type { SlotsRuntimeFace } from "../../slot-registration.ts";
import { PLUGINS_ITEM_KEY } from "./plugins-defaults.ts";
import type { PluginsExtraGroup } from "./plugins-groups.ts";
import type { PluginsKey } from "./plugins-locales.ts";
import type { PluginsItemRender } from "./plugins-render.ts";
import { selectionOf } from "./plugins-selection.ts";
import { PluginsEmptyArtwork } from "./plugins-empty-artwork.tsx";
import css from "./plugins-section.module.css";

/** 插件详情收到的 props。 */
export interface PluginsDetailProps {
  readonly slots: Pick<SlotsRuntimeFace, "entries" | "subscribe" | "getVersion">;
  readonly extraGroups: readonly PluginsExtraGroup[] | undefined;
  readonly domain: string;
  readonly renderPluginsItem: PluginsItemRender;
  readonly t: (key: PluginsKey) => string;
}

/**
 * 插件域的内容：内置卡片、追加分组的详情，或空态（上游 `ui-plugin-manager` 的空态图与文案）。
 * @param props - 位置读口、追加分组、当前域、渲染面与字典。
 * @returns 渲染结果。
 */
export function PluginsDetail({
  slots,
  extraGroups,
  domain,
  renderPluginsItem,
  t,
}: PluginsDetailProps): ReactNode {
  // 条目注册表会变（宿主命名空间 served 与否决定卡片在不在）：用它的版本号当快照。
  useSyncExternalStore(
    useCallback((listener: () => void) => slots.subscribe(PLUGINS_ITEM_KEY, listener), [slots]),
    () => slots.getVersion(PLUGINS_ITEM_KEY),
  );
  const groups = extraGroups ?? [];
  const selection = selectionOf(domain, groups);
  const itemIds = slots.entries(PLUGINS_ITEM_KEY).flatMap((entry) => entry.options.id ?? []);
  const activeItem =
    selection.kind === "item" && itemIds.includes(selection.id) ? selection.id : undefined;
  const activeGroup =
    selection.kind === "group" ? groups.find((group) => group.id === selection.groupId) : undefined;
  return (
    <div className={css.detail} data-role="plugins-detail">
      {activeItem !== undefined
        ? renderPluginsItem({ view: "page" }, { only: activeItem })
        : activeGroup !== undefined && selection.kind === "group"
          ? activeGroup.renderDetail(selection.entryId)
          : (
              <div className={css.empty} data-role="plugins-empty">
                <PluginsEmptyArtwork />
                <h2>{t("detail.empty")}</h2>
                <p>{t("detail.hint")}</p>
              </div>
            )}
    </div>
  );
}
