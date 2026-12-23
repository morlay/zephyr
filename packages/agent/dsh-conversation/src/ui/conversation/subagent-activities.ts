// 子智能体活动行：往 `sessionPanelActivities` 注册一条 `subagents` 活动（`order: 200`，排在团队任务 250、
// 后台任务 300 之前），会话面板按活动渲染成一节——状态图标、名称、相对时间与箭头都由上游 `ActivitySection` 摆，
// 本行只报数据（接口照上游 `ui-subagent/src/client/index.ts` 的注册与 `ui-session-panel/src/client/activities.ts` 的
// `SessionPanelActivityItem`）。
//
// **不装上游 `ui-subagent`**：它的血缘面包屑与拖拽投放不在本仓，所以那一行原本注册的活动源由本行补上。
//
// 行文本是子智能体的 `name`（不是创建标签 / 会话标题，与上游 0.3.0 的 `activity-name` 口径一致）：名称才是
// 委派与报告里的称呼；历史的 continuable / external 条目没有 name 时回落会话 id。
//
// `time` 交**数字**不交字符串：面板按状态自己算（运行中滴答成耗时、已完成后是相对时间），文案取面板自己的
// `sessionPanel` 字典（八语言）；交字符串既没有滴答，又多出一套平行文案。
//
// 数据面是宿主 `@deepseek-ai/dsh-subagent` 行注册的 `subagentCatalog` 投影
// （`sessions.list.projectionsBySession[*].values.subagentCatalog`），运行态取同一份目录的 `byId[id].running`
// 与子会话的 `subagentTiming` 投影；没有子代理时交空表（面板不渲染这一节）。
//
// 依赖顺序：`sessionPanelActivities` 由上游 `ui-session-panel` 的 `apply` 发布（`ctx.reflect.provide`），装配器在
// 那一行 mount 之后按名字采纳进令牌表——所以本行要排在 `SessionPanelSlots` 之后（`provideConversationUi()` 里
// `provideSessionShellSlots()` 在前、`provideSessionSlots()` 在后）。没装面板的装配里它是可选注入，本行静默不注册。
import type {
  SessionPanelActivity,
  SessionPanelActivityItem,
  SessionPanelActivityItemStatus,
} from "@deepseek-ai/dsh-client-ui-session-panel/client";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { propertyOf } from "@morlay/zephyr-app/contract";
import {
  SessionPanelActivitiesClient,
  SessionController,
  type SessionCatalogState,
} from "@morlay/dsh-conversation/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { LocaleRegistrar, SidebarRight, SidebarRightSurfaces } from "@morlay/zephyr-ui/contract";
import { openSessionAside } from "./session-side-tab.tsx";
import { SubagentDictionary } from "./subagent.locales.ts";

/** 活动 id（也是面板分节的 id、键式槽位的 entry 名）。 */
const SUBAGENT_ACTIVITY_ID = "subagents";

/** 面板分节的排序权重（上游 `ui-subagent` 的同值：在团队任务 250 与后台任务 300 之前）。 */
const SUBAGENT_ACTIVITY_ORDER = 200;

/** 目录里的一条子智能体（`subagentCatalog` 条目的本行视图）。 */
interface CatalogEntry {
  readonly id: SessionId;
  /** `external` 是外部执行，没有本地子会话：不能点开、也不会在运行。 */
  readonly external: boolean;
  /** 行文本：`name`（continuable / external 条目），没有就回落 id。 */
  readonly name: string;
  /** 条目创建时刻（epoch 毫秒；没有计时投影时它是 `time` 的兜底）。 */
  readonly createdAt: number;
}

/**
 * 一条 `subagentCatalog` 条目 → 本行视图（缺 id 的坏条目不展示）。
 * @param raw - 投影里的条目。
 * @returns 条目视图，或 `undefined`。
 */
function entryOf(raw: unknown): CatalogEntry | undefined {
  const id = propertyOf(raw, "id");
  if (typeof id !== "string" || id === "") return undefined;
  const mode = propertyOf(raw, "mode");
  const external = mode === "external";
  const rawName = propertyOf(raw, "name");
  const named = mode === "continuable" || external;
  const name = named && typeof rawName === "string" && rawName !== "" ? rawName : id;
  const createdAt = propertyOf(raw, "createdAt");
  return {
    id: SessionId(id),
    external,
    name,
    createdAt: typeof createdAt === "number" ? createdAt : 0,
  };
}

/** 一条子智能体在面板里的状态与时间戳（`SessionPanelActivityItem` 的那两格）。 */
interface EntryState {
  readonly status: SessionPanelActivityItemStatus;
  readonly time: number;
}

/**
 * 按子会话的运行态与计时投影给出状态与 `time`（与上游 `subagentActivities` 同一套判据）：
 * 运行中 → `running`（时间取当前回合起点）；上一回合正常结束 → `done`（取结束时刻）；其余 → `inactive`。
 * @param entry - 目录条目。
 * @param summary - 目录里该子会话的行（可能还没有）。
 * @returns 状态与时间戳。
 */
function stateOf(entry: CatalogEntry, summary: unknown): EntryState {
  const timing = entry.external
    ? undefined
    : propertyOf(propertyOf(summary, "projectionValues"), "subagentTiming");
  const endedAt = propertyOf(timing, "lastTurnEndedAt");
  const updatedAt = propertyOf(summary, "updatedAt");
  const updated = typeof updatedAt === "number" ? updatedAt : 0;
  if (!entry.external && propertyOf(summary, "running") === true) {
    const since = propertyOf(propertyOf(timing, "active"), "since");
    return {
      status: "running",
      time: typeof since === "number" ? since : entry.createdAt,
    };
  }
  if (!entry.external && propertyOf(timing, "lastTurnCompleted") === true) {
    return {
      status: "done",
      time: typeof endedAt === "number" ? endedAt : updated,
    };
  }
  return {
    status: "inactive",
    time: typeof endedAt === "number" ? endedAt : Math.max(updated, entry.createdAt),
  };
}

/**
 * 一个会话的 `subagentCatalog` 投影 → 面板活动条目（投影不在 / 不是数组就是空表）。
 * @param list - `sessions.list` 的快照。
 * @param sessionId - 面板所属会话 id。
 * @param openChild - 点一行时把那个子代理会话开到右栏的回调。
 * @returns 活动条目。
 */
function itemsOf(
  list: SessionCatalogState,
  sessionId: SessionId,
  openChild: (childId: SessionId) => void,
): readonly SessionPanelActivityItem[] {
  const projections = propertyOf(list, "projectionsBySession");
  const values = propertyOf(propertyOf(projections, sessionId), "values");
  const catalog = propertyOf(values, "subagentCatalog");
  if (!Array.isArray(catalog)) return [];
  const items: SessionPanelActivityItem[] = [];
  for (const raw of catalog) {
    const entry = entryOf(raw);
    if (entry === undefined) continue;
    const { status, time } = stateOf(entry, list.byId[entry.id]);
    items.push({
      id: entry.id,
      status,
      text: entry.name,
      time,
      action: entry.external
        ? undefined
        : {
            kind: "goto",
            onClick: () => {
              openChild(entry.id);
            },
          },
    });
  }
  return items;
}

/** 子智能体活动行：`sessionPanelActivities` 的 `subagents` 活动源（没装面板时不注册）。 */
@Injectable()
export class SubagentActivities implements OnInit, OnDispose {
  /** 面板发布的活动注册表（可选：不装 `SessionPanelSlots` 的装配里没有它）。 */
  private readonly activities = inject.optional(SessionPanelActivitiesClient);

  private readonly sessions = inject(SessionController);

  private readonly sidebarRight = inject(SidebarRight);

  /** 右栏的每会话 surface（本层扩展面）：会话项写进右栏走它的 store 动作。 */
  private readonly surfaces = inject(SidebarRightSurfaces);

  private readonly locale = inject(LocaleRegistrar);

  private dispose: (() => void) | undefined;

  /** 装配期：往 `sessionPanelActivities` 注册子智能体活动（随行撤销）。 */
  onInit(): void {
    const activities = this.activities;
    if (activities === undefined) return;
    this.dispose = activities.register(this.activityOf());
  }

  /** 卸载：撤掉那条活动注册。 */
  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }

  /**
   * 交给面板的活动声明。
   * @returns 活动（id / order / 标题 / 观察面）。
   */
  private activityOf(): SessionPanelActivity {
    const t = this.locale.bind(SubagentDictionary);
    return {
      id: SUBAGENT_ACTIVITY_ID,
      order: SUBAGENT_ACTIVITY_ORDER,
      // 岛上的活动图标位归上游 `ui-subagent`（本仓不装它，`subagents` 没有图标条目）：不上岛，免得空一个图标位；
      // 面板里的分节照常显示。
      showOnIsland: false,
      title: () => t("section.title"),
      observe: (sessionId) => this.observeOf(sessionId),
    };
  }

  /**
   * 一个会话的活动条目观察面：`sessions.list` 快照换了一份才重算，没换就交同一个数组。
   * @param sessionId - 面板所属会话 id。
   * @returns 可观察的条目表。
   */
  private observeOf(sessionId: SessionId): ReturnType<SessionPanelActivity["observe"]> {
    const openChild = (childId: SessionId): void => {
      const main = this.sidebarRight.mounted.getSnapshot();
      if (main === undefined) return;
      openSessionAside({ surfaces: this.surfaces, sessions: this.sessions, main }, childId);
    };
    let cachedList: SessionCatalogState | undefined;
    let cached: readonly SessionPanelActivityItem[] = [];
    return {
      getSnapshot: () => {
        const list = this.sessions.list.getSnapshot();
        if (list !== cachedList) {
          cachedList = list;
          cached = itemsOf(list, sessionId, openChild);
        }
        return cached;
      },
      subscribe: (listener) => this.sessions.list.subscribe(listener),
    };
  }
}
