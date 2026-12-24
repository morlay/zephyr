// 「插件」分节里由上层追加的分组（连接器这类由域拥有的列表）。
//
// 分节只认「分组」这个机制：标题、条目与选中后的详情由提供方给（`PluginsExtraGroups` 的实现住上层的
// 域包）——框架层不认识「连接器」或 MCP。
import type { ReactNode } from "react";
import { Injectable } from "@morlay/zephyr";

/** 追加分组里的一个条目。 */
export interface PluginsExtraGroupEntry {
  /** 分组内唯一的条目 id。 */
  readonly id: string;
  /** 导航上显示的名字。 */
  readonly label: string;
  /** 是否处于启用状态（`false` 时条目变淡；省略不表状态）。 */
  readonly enabled?: boolean;
}

/** 一个追加分组：条目（响应式）与选中条目后的详情。 */
export interface PluginsExtraGroup {
  /** 分组 id（`settings.plugins.groups` 里的身份）。 */
  readonly id: string;
  /** 分组标题。 */
  readonly label: string;
  /** 当前条目（**稳定引用**：`useSyncExternalStore` 的快照）。 */
  readonly entries: () => readonly PluginsExtraGroupEntry[];
  /** 观察条目变化。 */
  readonly subscribe: (listener: () => void) => () => void;
  /** 选中一条时右侧渲染的详情。 */
  readonly renderDetail: (entryId: string) => ReactNode;
  /** 分组标题右侧的动作（例如新增）：回调把选中的条目 id 交给分节。 */
  readonly renderAction?: ((onSelect: (entryId: string) => void) => ReactNode) | undefined;
}

/** 提供「插件」分节追加分组的服务（可选：装配里没有实现时，分节只有「内置」组）。 */
@Injectable()
export abstract class PluginsExtraGroups {
  /** @returns 全部追加分组（按登记顺序）。 */
  abstract groups(): readonly PluginsExtraGroup[];
}
