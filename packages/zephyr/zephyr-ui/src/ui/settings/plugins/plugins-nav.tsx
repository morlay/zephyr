// 设置页左列：搜索框 + 顶部的分节入口项（通用设置 / 模型 …）+「内置」组 + 上层追加的分组。
//
// 入口项是 `settings.section` 的条目（`general` / `models` 这类不在插件域里的分节）：它们是左列最上面的普通行、
// 位于「内置」组之上，点它们切到 `/settings/<id>`。「内置」组读 `plugins.item` 位置的条目（上游内置配置客户端
// 行注册在这一格）；选中项就是地址里的域（`plugin:<条目 id>` / `plugin:<分组 id>:<条目 id>`）。追加分组（连接器）
// 的条目来自 `PluginsExtraGroups` 的实现。导航不写死任何条目 id 或分组名。
import { useCallback, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import type { SlotsRuntimeFace } from "../../slot-registration.ts";
import { PLUGINS_ITEM_KEY } from "./plugins-defaults.ts";
import type { PluginsExtraGroup } from "./plugins-groups.ts";
import type { PluginsKey } from "./plugins-locales.ts";
import { selectionOf } from "./plugins-selection.ts";
import {
  PluginArtworkDefault,
  PluginArtworkLoop,
  PluginArtworkModel,
  PluginArtworkSearch,
  PluginArtworkSettings,
  PluginArtworkSubagent,
  PluginArtworkTerminal,
} from "./plugin-artwork.tsx";
import {
  activeStyle,
  entriesStyle,
  entryArtworkStyle,
  entryLabelStyle,
  entryListStyle,
  entryStyle,
  groupHeadStyle,
  groupStyle,
  groupTitleStyle,
  navStyle,
  searchFieldStyle,
  searchLeadingStyle,
  searchStyle,
} from "./plugins-section.css.ts";

/** 左列顶部的一个分节入口项（`settings.section` 的条目）。 */
export interface PluginsNavEntry {
  /** 条目 id（也是它地址里的域）。 */
  readonly id: string;
  /** 导航上显示的名字。 */
  readonly label: string;
}

/** 左列导航收到的 props。 */
export interface PluginsNavProps {
  readonly slots: Pick<SlotsRuntimeFace, "entries" | "subscribe" | "getVersion">;
  readonly entries: readonly PluginsNavEntry[];
  readonly extraGroups: readonly PluginsExtraGroup[] | undefined;
  readonly domain: string;
  readonly navigate: (domain: string) => void;
  readonly t: (key: PluginsKey) => string;
}

/** 一条内置配置（导航行要的三样）。 */
interface PluginsEntryRow {
  readonly id: string;
  readonly label: string;
  readonly order: number;
}

/**
 * 搜索框的前置放大镜（lucide 的 `search` 字形，几何与本包 `components/icons/icons.tsx` 里那枚同源）。
 *
 * 就地写死一小段 svg 而不是引 `components/icons`：`src/ui` 面不许跨面引 `components`（面矩阵）；
 * 盒尺寸由 `.searchLeading` 定。
 */
function SearchIcon(): ReactNode {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={12}
      height={12}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="lucide-search"
    >
      <path d="m21 21-4.34-4.34" />
      <circle cx="11" cy="11" r="8" />
    </svg>
  );
}

/**
 * 入口项的插图：与内置条目的插图同一套尺寸（22px）与配色（渐变），模型用星芒、其余用齿轮。
 * @param id - 分节 id。
 * @returns 插图元素。
 */
function entryArtworkOf(id: string): ReactNode {
  return id === "models" ? <PluginArtworkModel size={22} /> : <PluginArtworkSettings size={22} />;
}

/**
 * `plugins.item` 位置的条目清单（按 `order` 升序，同序保持注册顺序）。
 * @param slots - 位置读口。
 * @returns 条目清单。
 */
function entriesOf(slots: PluginsNavProps["slots"]): readonly PluginsEntryRow[] {
  return slots
    .entries(PLUGINS_ITEM_KEY)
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
 * 内置条目的插图：与上游 `ui-plugin-manager` 的 `ITEM_ARTWORK` 同表，表里没有的用默认插图。
 * @param id - 条目 id。
 * @returns 插图元素。
 */
function artworkOf(id: string): ReactNode {
  switch (id) {
    case "shell":
      return <PluginArtworkTerminal size={22} />;
    case "agent-loop":
      return <PluginArtworkLoop size={22} />;
    case "subagent":
      return <PluginArtworkSubagent size={22} />;
    case "web-search":
      return <PluginArtworkSearch size={22} />;
    default:
      return <PluginArtworkDefault size={22} />;
  }
}

/**
 * 一条条目的插图（内置条目按 id 取，其它用默认插图）。
 * @param props - 条目 id。
 * @returns 插图元素。
 */
function EntryArtwork({ id }: { readonly id: string }): ReactNode {
  return (
    <span className={entryArtworkStyle} data-role="plugins-entry-artwork" aria-hidden="true">
      {artworkOf(id)}
    </span>
  );
}

/**
 * 一个追加分组（标题 + 条目列表）：条目来自分组的快照，搜索词与选中项由导航给。
 * @param props - 分组、搜索词、选中项与选中回调。
 * @returns 渲染结果。
 */
function ExtraGroupBlock({
  group,
  needle,
  activeEntryId,
  onSelect,
}: {
  readonly group: PluginsExtraGroup;
  readonly needle: string;
  readonly activeEntryId: string | undefined;
  readonly onSelect: (entryId: string) => void;
}): ReactNode {
  const entries = useSyncExternalStore(group.subscribe, group.entries);
  const visible =
    needle === "" ? entries : entries.filter((entry) => entry.label.toLowerCase().includes(needle));
  return (
    <section className={groupStyle} data-group={group.id}>
      <div className={groupHeadStyle}>
        <h3 className={groupTitleStyle}>{group.label}</h3>
        {group.renderAction?.(onSelect)}
      </div>
      <div className={entriesStyle}>
        {visible.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={entry.id === activeEntryId ? `${entryStyle} ${activeStyle}` : entryStyle}
            data-plugin-role={`${group.id}:${entry.id}`}
            data-role="plugins-entry"
            data-enabled={entry.enabled === false ? "false" : undefined}
            aria-current={entry.id === activeEntryId ? "true" : undefined}
            onClick={() => {
              onSelect(entry.id);
            }}
          >
            <EntryArtwork id={entry.id} />
            <span className={entryLabelStyle}>{entry.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * 设置页左列：搜索、分节入口项、内置配置与追加分组的条目。
 * @param props - 位置读口、入口项、追加分组、当前域、导航与字典。
 * @returns 渲染结果。
 */
export function PluginsNav({
  slots,
  entries,
  extraGroups,
  domain,
  navigate,
  t,
}: PluginsNavProps): ReactNode {
  // 条目注册表会变（宿主命名空间 served 与否决定卡片在不在）：用它的版本号当快照。
  const version = useSyncExternalStore(
    useCallback((listener: () => void) => slots.subscribe(PLUGINS_ITEM_KEY, listener), [slots]),
    () => slots.getVersion(PLUGINS_ITEM_KEY),
  );
  // 版本变了会重渲染，这里直接算（不另给 useMemo 塞一个它读不到的依赖）。
  const rows = entriesOf(slots);
  void version;
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const groups = extraGroups ?? [];
  const selection = selectionOf(domain, groups);
  const visible =
    needle === "" ? rows : rows.filter((row) => row.label.toLowerCase().includes(needle));
  const activeItem = selection.kind === "item" ? selection.id : undefined;
  return (
    <nav className={navStyle} data-role="settings-nav" aria-label={t("title")}>
      <div className={searchFieldStyle}>
        <span className={searchLeadingStyle} aria-hidden="true">
          <SearchIcon />
        </span>
        <input
          className={searchStyle}
          type="search"
          value={query}
          placeholder={t("search")}
          aria-label={t("search")}
          data-role="plugins-search"
          onChange={(event) => {
            setQuery(event.currentTarget.value);
          }}
        />
      </div>
      <div className={entryListStyle} data-role="settings-nav-entries">
        {entries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={entry.id === domain ? `${entryStyle} ${activeStyle}` : entryStyle}
            aria-current={entry.id === domain ? "true" : undefined}
            data-section-role={entry.id}
            data-role="button"
            onClick={() => {
              navigate(entry.id);
            }}
          >
            {/* 与带插图的条目同一个 24px 内容位：文字起点与上下留白都对齐。 */}
            <span className={entryArtworkStyle} aria-hidden="true">
              {entryArtworkOf(entry.id)}
            </span>
            <span className={entryLabelStyle}>{entry.label}</span>
          </button>
        ))}
      </div>
      <section className={groupStyle} data-group="builtin">
        <div className={groupHeadStyle}>
          <h3 className={groupTitleStyle}>{t("builtin")}</h3>
        </div>
        <div className={entriesStyle}>
          {visible.map((row) => (
            <button
              key={row.id}
              type="button"
              className={row.id === activeItem ? `${entryStyle} ${activeStyle}` : entryStyle}
              data-plugin-role={row.id}
              data-role="plugins-entry"
              aria-current={row.id === activeItem ? "true" : undefined}
              onClick={() => {
                navigate(`plugin:${row.id}`);
              }}
            >
              <EntryArtwork id={row.id} />
              <span className={entryLabelStyle}>{row.label}</span>
            </button>
          ))}
        </div>
      </section>
      {groups.map((group) => (
        <ExtraGroupBlock
          key={group.id}
          group={group}
          needle={needle}
          activeEntryId={
            selection.kind === "group" && selection.groupId === group.id
              ? selection.entryId
              : undefined
          }
          onSelect={(entryId) => {
            navigate(`plugin:${group.id}:${entryId}`);
          }}
        />
      ))}
    </nav>
  );
}
