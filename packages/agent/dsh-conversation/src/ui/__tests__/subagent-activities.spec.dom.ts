// 判据：子智能体活动行（`sessionPanelActivities` 的 `subagents` 一节）。
// - 注册：id `subagents`、order 200、不上岛、标题取本仓 `subagent` 字典（不是键名）；
// - 条目：行文本是子智能体的 `name`（不是创建标签 / 会话标题；one-shot 取 id）、状态（running / done / inactive）
//   与数字 `time`、点一行把那个子代理会话开到右栏 `session://<子id>`（`openSessionAside`），`external` 无点击；
// - 空：没有子代理（或投影不在）时交空表（面板不渲染这一节）；
// - 没装面板（没有 `sessionPanelActivities`）的装配里本行静默不注册、不报错。
import { bootstrapApplication, configure, inject, Injectable, type OnInit } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { onTestFinished } from "vitest";
import {
  ConfigFormsInMemory,
  installMemoryStorage,
  provideClientChain,
} from "@morlay/zephyr-app/ui";
import { SessionPanelActivitiesClient, SessionController } from "@morlay/dsh-conversation/contract";
import type { SessionPanelActivity } from "@deepseek-ai/dsh-client-ui-session-panel/client";
import { SessionId } from "@morlay/dsh-session/endpoint";
import {
  Locale,
  SidebarRight,
  SlotsClient as Slots,
  type SlotScopeAdapter,
  type StandardSourceBinding,
} from "@morlay/zephyr-ui/contract";
import {
  registerAtRuntime,
  SidebarRightDefault,
  type SlotsRuntimeFace,
} from "@morlay/zephyr-ui/ui";
import { SubagentActivities } from "../conversation/subagent-activities.ts";
import { SUBAGENT_LOCALES } from "../conversation/subagent.locales.ts";
import { SubagentSlots } from "../conversation/subagent-slots.ts";

/** 面板所属会话与三个子代理 id（两个本地、一个外部执行）。 */
const MAIN = SessionId("subagent-main");
const CHILD_A = SessionId("subagent-child-a");
const CHILD_B = SessionId("subagent-child-b");
const EXTERNAL = "external-1";

/** 假会话目录的快照（`sessions.list` 的 `getSnapshot` 产物；只写活动行读的那几格）。 */
interface CatalogFixture {
  readonly ids: readonly SessionId[];
  readonly phase: string;
  readonly byId: Readonly<Record<string, unknown>>;
  readonly projectionsBySession: Readonly<Record<string, unknown>>;
}

/** 可推送的假会话目录（`sessions.list` 的替身：换快照就通知订阅者）。 */
function createCatalog(initial: CatalogFixture) {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  return {
    list: {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    set: (next: CatalogFixture): void => {
      snapshot = next;
      for (const listener of listeners) listener();
    },
  };
}

/** 空目录（起手没有会话）。 */
const EMPTY_CATALOG: CatalogFixture = {
  ids: [],
  byId: {},
  phase: "ready",
  projectionsBySession: {},
};

/** 一条会话目录行（只给本 spec 用到的成员，其余按 `SessionSummary` 补齐）。 */
function summaryOf(
  sessionId: SessionId,
  extra: {
    readonly running?: boolean;
    readonly updatedAt?: number;
    readonly projectionValues?: Record<string, unknown>;
  } = {},
) {
  return {
    sessionId,
    agentAvailable: true,
    updatedAt: extra.updatedAt ?? 0,
    running: extra.running ?? false,
    blank: false,
    ...(extra.projectionValues === undefined ? {} : { projectionValues: extra.projectionValues }),
  };
}

/** 装配夹具用的空组件（只为声明位置）。 */
function Blank(): null {
  return null;
}

/** 测试用：声明 `root`（本 spec 不渲 root，只为让 `Slots` 有一格可注册）。 */
@Injectable()
class DeclareRoot implements OnInit {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  onInit(): void {
    registerAtRuntime(this.slots, { name: "root", priority: -1 }, Blank);
  }
}

/**
 * 一个固定 key 的 session 作用域 adapter（右栏的「在屏会话」从它读）。
 * @param key - 当前在屏的会话 id。
 * @returns 作用域 adapter。
 */
function sessionScope(key: SessionId): SlotScopeAdapter {
  const snapshot: StandardSourceBinding = { key, hooks: {}, keyedHooks: {}, props: {} };
  const source = { getSnapshot: () => snapshot, subscribe: () => () => {} };
  return { current: source, bindingSource: () => source };
}

/** 一次装配的结果：应用句柄 + 捕获到的活动注册。 */
interface Mounted {
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly registered: readonly SessionPanelActivity[];
}

/**
 * 装一次：框架链 + 右栏控制器 + 子代理字典行与活动行（`sessionPanelActivities` 用记录替身还是缺席由参数定）。
 * @param options - `withPanel` 为 false 时不提供 `sessionPanelActivities`。
 * @returns 装配句柄与注册记录。
 */
async function mount(
  options: { readonly withPanel?: boolean; readonly catalog?: CatalogFixture } = {},
): Promise<Mounted> {
  onTestFinished(installMemoryStorage());
  const catalog = createCatalog(options.catalog ?? EMPTY_CATALOG);
  const registered: SessionPanelActivity[] = [];
  const panelRow =
    options.withPanel === false
      ? []
      : [
          {
            provide: SessionPanelActivitiesClient,
            useValue: {
              register(activity: SessionPanelActivity): () => void {
                registered.push(activity);
                return () => {};
              },
            },
          },
        ];
  const app = await bootstrapApplication({
    providers: [
      ConfigFormsInMemory,
      ...provideClientChain(configure(SidebarRightDefault, { onScreenScope: "session" })),
      { provide: SessionController, useValue: { list: catalog.list } },
      ...panelRow,
      DeclareRoot,
      SubagentSlots,
      SubagentActivities,
    ],
    timeoutMs: 60_000,
  });
  app.get(Slots).installScope("session", sessionScope(MAIN));
  return { app, registered };
}

describe("子智能体活动行：注册", () => {
  test("id `subagents`、order 200、不上岛、标题取本仓 `subagent` 字典", async () => {
    const { app, registered } = await mount({ withPanel: true });
    try {
      expect(
        registered.map((activity) => activity.id),
        "面板里多出一节子智能体",
      ).toEqual(["subagents"]);
      const activity = registered[0];
      if (activity === undefined) throw new Error("没有捕获到活动");
      expect(activity.order, "排在团队任务 250 / 后台任务 300 之前").toBe(200);
      expect(activity.showOnIsland, "不上岛（岛上没有子智能体的图标条目）").toBe(false);
      const title = activity.title();
      expect(title, "标题不是键名（字典数据真的注册上了）").not.toBe("section.title");
      expect(
        Object.values(SUBAGENT_LOCALES).map((dict) => dict["section.title"]),
        "标题取本仓 `subagent` 字典的 `section.title`（八语言之一）",
      ).toContain(title);
      // 换语言后标题跟着变（面板按 locale 修订号重读 `title()`）。
      const locale = app.get(Locale);
      const before = title;
      locale.setLocale(locale.getSnapshot().active === "en" ? "zh" : "en");
      expect(activity.title(), "标题跟着当前语言走").not.toBe(before);
    } finally {
      await app.dispose();
    }
  });

  test("没装面板（没有 `sessionPanelActivities`）时不注册、不报错", async () => {
    const { app, registered } = await mount({ withPanel: false });
    try {
      expect(registered, "没有面板就没有可注册的去处").toEqual([]);
    } finally {
      await app.dispose();
    }
  });
});

describe("子智能体活动行：条目", () => {
  /** 一个有子代理目录的会话（三个条目：运行中的 continuable、已完成的一次性子代理、外部执行）。 */
  const NOW = 5_000_000;
  const CATALOG: CatalogFixture = {
    ids: [MAIN, CHILD_A, CHILD_B],
    phase: "ready",
    byId: {
      [MAIN]: summaryOf(MAIN, { updatedAt: NOW }),
      [CHILD_A]: summaryOf(CHILD_A, {
        running: true,
        updatedAt: NOW - 60_000,
        projectionValues: {
          subagentTiming: { settledMs: 0, active: { since: NOW - 30_000, through: NOW - 1_000 } },
        },
      }),
      [CHILD_B]: summaryOf(CHILD_B, {
        updatedAt: NOW - 120_000,
        projectionValues: {
          subagentTiming: { settledMs: 10, lastTurnCompleted: true, lastTurnEndedAt: NOW - 90_000 },
        },
      }),
    },
    projectionsBySession: {
      [MAIN]: {
        state: "ready",
        error: null,
        values: {
          subagentCatalog: [
            {
              id: CHILD_A,
              mode: "continuable",
              name: "alpha",
              label: "甲",
              createdAt: NOW - 300_000,
            },
            { id: CHILD_B, mode: "one-shot", label: "乙", createdAt: NOW - 240_000 },
            { id: EXTERNAL, mode: "external", name: "外部", createdAt: NOW - 180_000 },
          ],
        },
      },
    },
  };

  test("items：行文本取 `name`（不是 label）、状态与 `time`、`external` 无点击", async () => {
    const { app, registered } = await mount({ catalog: CATALOG });
    try {
      const activity = registered[0];
      if (activity === undefined) throw new Error("没有捕获到活动");
      const snapshot = activity.observe(MAIN);
      const items = snapshot.getSnapshot();
      expect(
        items.map((item) => item.text),
        "continuable 取 name（不是 label `甲`）、one-shot 取 id（不是 label `乙`）、external 取 name",
      ).toEqual(["alpha", CHILD_B, "外部"]);
      expect(
        items.map((item) => item.status),
        "运行中 / 已完成（上一回合正常结束）/ 未运行",
      ).toEqual(["running", "done", "inactive"]);
      expect(
        items.map((item) => item.time),
        "running 取当前回合起点、done 取上一回合结束时刻、其余取创建时刻",
      ).toEqual([NOW - 30_000, NOW - 90_000, NOW - 180_000]);
      expect(
        items.map((item) => item.action?.kind),
        "两个本地子代理可点开（goto），外部执行没有本地会话",
      ).toEqual(["goto", "goto", undefined]);
      expect(snapshot.getSnapshot(), "目录没换时交同一个数组").toBe(items);
    } finally {
      await app.dispose();
    }
  });

  test("点一行：把那个子代理会话开到右栏 `session://<子id>`（`openSessionAside`）", async () => {
    const { app, registered } = await mount({ catalog: CATALOG });
    try {
      const activity = registered[0];
      if (activity === undefined) throw new Error("没有捕获到活动");
      const item = activity.observe(MAIN).getSnapshot()[0];
      if (item?.action?.kind !== "goto") throw new Error("第一行不是 goto");
      item.action.onClick();
      const tabs = app.get(SidebarRight).tabsIn(MAIN);
      expect(tabs, "点一行应在右栏开出一格会话项").toHaveLength(1);
      expect(tabs[0]?.contentId, "会话项的内容身份").toBe("session://subagent-child-a");
      expect(tabs[0]?.kind, "会话项的类型").toBe("session");
    } finally {
      await app.dispose();
    }
  });

  test("空：没有子代理（或投影不在）时交空表，面板不渲染这一节", async () => {
    const { app, registered } = await mount({
      catalog: {
        ...EMPTY_CATALOG,
        ids: [MAIN],
        byId: { [MAIN]: summaryOf(MAIN) },
        projectionsBySession: {
          [MAIN]: { state: "ready", error: null, values: { subagentCatalog: [] } },
        },
      },
    });
    try {
      const activity = registered[0];
      if (activity === undefined) throw new Error("没有捕获到活动");
      expect(activity.observe(MAIN).getSnapshot(), "空目录给空表").toEqual([]);
      expect(activity.observe(CHILD_A).getSnapshot(), "投影不在的会话也给空表").toEqual([]);
    } finally {
      await app.dispose();
    }
  });
});
