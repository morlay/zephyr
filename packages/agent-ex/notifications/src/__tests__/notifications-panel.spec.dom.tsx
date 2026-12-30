// 通知面板的展示与交互：一条 items 列表按 kind 分支（提问 / 审批同列）、按条目自带的工作区分组、
// 摘要行（未读点 / 会话 / 状态 / 时间）、点条目展开（收起只显示摘要）、每道题从上到下铺开（选一项 / 多选 /
// 自定义文本 / 提交汇总 / 未答按跳过）、忽略 / 已读、审批项展开给「打开会话 / 拒绝 / 批准一次」（已决定只读）、
// 筛选条（只看未读）、只读答案、错误态、滚动容器结构，以及入口上的未读黄点。
//
// 面板是纯展示组件（store 面由用例给替身）：这里只判它渲染什么、点了调哪个方法；
// wire 与系统通知在 `notifications-store.spec.dom.ts` 里判。
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import type {
  ApprovalNotificationItem,
  QuestionNotificationItem,
} from "@morlay/notifications/endpoint";
import { NotificationsPanelBody } from "../ui/notifications-panel.view.tsx";
import { sortNotifications } from "../ui/notifications.store.ts";
import { NotificationsUnreadBadge } from "../ui/notifications.view.tsx";
import type { NotificationsSnapshot, NotificationsStoreFace } from "../ui/view-props.ts";

/**
 * 本用例收尾：卸载本轮渲染的 DOM。
 *
 * 用 `onTestFinished` 而不是 `afterEach`：本仓的 lint 不许用例写钩子（收尾要么进测试入口的 fixture，
 * 要么在用例自己身上登记）。
 */
function trackCleanup(): void {
  onTestFinished(() => {
    cleanup();
  });
}

/** 一条提问条目的 wire 形状（缺省是待答未读）。 */
function itemOf(
  id: string,
  extra: Partial<QuestionNotificationItem> = {},
): QuestionNotificationItem {
  return {
    id,
    kind: "question",
    sessionId: "s-1",
    questions: [{ id: "q1", question: `问题 ${id}？` }],
    state: "pending",
    createdAt: 1_000,
    read: false,
    ...extra,
  };
}

/** 一条待批审批条目（缺省未读待批）。 */
const APPROVAL: ApprovalNotificationItem = {
  id: "approval:a-1",
  kind: "approval",
  sessionId: "s-1",
  state: "pending",
  createdAt: 1_500,
  read: false,
  toolName: "bash",
  callId: "call-9",
  reason: "要执行 rm -rf build",
  target: { agentId: "s-1", event: "approval/request", callId: "call-9" },
};

/** 记下被调用的写口与刷新（替身的全部副作用）。 */
interface Recorder {
  readonly calls: string[];
  readonly store: NotificationsStoreFace;
}

/** 造一个 store 替身：snapshot 固定，写口只记账。 */
function storeOf(
  snapshot: NotificationsSnapshot,
  options: { readonly permission?: ReturnType<NotificationsStoreFace["permission"]> } = {},
): Recorder {
  trackCleanup();
  const calls: string[] = [];
  let permission = options.permission ?? "default";
  const store: NotificationsStoreFace = {
    snapshot: () => snapshot,
    subscribe: () => () => {},
    refresh: async () => {
      calls.push("refresh");
    },
    answer: async (itemId, answers) => {
      calls.push(`answer:${itemId}:${JSON.stringify(answers)}`);
    },
    ignore: async (itemId) => {
      calls.push(`ignore:${itemId}`);
    },
    markRead: async (itemId) => {
      calls.push(`read:${itemId}`);
    },
    permission: () => permission,
    requestPermission: async () => {
      calls.push("requestPermission");
      permission = "granted";
    },
    lastSystemNotificationError: () => undefined,
    decideApproval: async (item, decision) => {
      calls.push(`decide:${item.id}:${decision}`);
    },
  };
  return { calls, store };
}

/** 按选择器取一个元素（取不到就抛出：用例里的定位失败要大声）。 */
function elementOf(selector: string, root: ParentNode = document): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`没有元素 ${selector}`);
  return element;
}

/** 列表里每一条的 id（按渲染顺序）。 */
function rowIds(): readonly string[] {
  return [...document.querySelectorAll("[data-role='list-row']")].map(
    (element) => element.getAttribute("data-item") ?? "",
  );
}

/** 某一条列表行（按 `data-item` 取）。 */
function rowOf(itemId: string): HTMLElement {
  return elementOf(`[data-role="list-row"][data-item="${itemId}"]`);
}

/** 点开 / 收起某一条（点行头的按钮；展开是手风琴语义：收起时只显示摘要）。 */
function toggleRow(itemId: string): void {
  fireEvent.click(elementOf("[data-role='list-row-head']", rowOf(itemId)));
}

/** 某个工作区分组的组头文本（标题 + 计数）。 */
function groupHeadOf(title: string): string {
  const head = screen.getByText(title).closest("[data-role='list-group-head']");
  if (head === null) throw new Error(`没有分组头 ${title}`);
  return head.textContent ?? "";
}

/** 某个工作区分组里的条目 id（按渲染顺序）。 */
function rowIdsInGroup(title: string): readonly string[] {
  const group = screen.getByText(title).closest("[data-role='list-group']");
  if (group === null) throw new Error(`没有分组 ${title}`);
  return [...group.querySelectorAll("[data-role='list-row']")].map(
    (row) => row.getAttribute("data-item") ?? "",
  );
}

/** 某一道题那一块（按题目 id 取；展开后所有题都在页面上）。 */
function questionOf(questionId: string): Element {
  const field = document.querySelector(`[data-role="fieldset"][data-question="${questionId}"]`);
  if (field === null) throw new Error(`没有题目 ${questionId}`);
  return field;
}

/** 题里那块自定义文本（无选项的题）。 */
function textareaOf(questionId: string): HTMLTextAreaElement {
  const field = questionOf(questionId).querySelector<HTMLTextAreaElement>("textarea");
  if (field === null) throw new Error(`题目 ${questionId} 没有文本框`);
  return field;
}

describe("通知面板", () => {
  test("挂载就拉一次列表，空列表给一句空态", async () => {
    const { calls, store } = storeOf({ items: [], loaded: true });
    render(<NotificationsPanelBody store={store} />);
    expect(screen.getByText("没有通知")).toBeDefined();
    await waitFor(() => {
      expect(calls).toContain("refresh");
    });
  });

  test("未答 / 未读优先、时间倒序（顺序来自 store 的排序，两种 kind 同一个口径）", () => {
    const sorted = sortNotifications([
      itemOf("answered-old", { state: "answered", read: true, createdAt: 900 }),
      itemOf("pending-new", { createdAt: 3_000 }),
      itemOf("pending-old", { createdAt: 1_000 }),
      { ...APPROVAL, createdAt: 2_000 },
      itemOf("read-answered", { state: "answered", read: true, createdAt: 5_000 }),
    ]);
    const { store } = storeOf({ items: sorted, loaded: true });
    render(<NotificationsPanelBody store={store} />);
    // 待答 / 待批的在前（新的在前），已读的在后。
    expect(rowIds()).toEqual([
      "pending-new",
      APPROVAL.id,
      "pending-old",
      "read-answered",
      "answered-old",
    ]);
  });

  test("每一行显示会话、时间、状态与问题摘要；未读的带未读点（warning 档，与侧栏「待回答」同一个）", () => {
    const { store } = storeOf({
      items: [
        itemOf("call-1", {
          sessionId: "s-42",
          createdAt: 1_700_000_000_000,
          questions: [
            { id: "q1", question: "要发布吗？" },
            { id: "q2", question: "发布到哪？" },
          ],
        }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    expect(screen.getByText(/要发布吗？ \+1 题/u)).toBeDefined();
    expect(screen.getByText("会话: s-42")).toBeDefined();
    expect(screen.getByText("待回答")).toBeDefined();
    const row = rowOf("call-1");
    expect(row.getAttribute("data-unread")).toBe("true");
    const dot = row.querySelector("[data-role='unread-dot'] [data-role='state-dot']");
    expect(dot?.getAttribute("data-state")).toBe("warning");
    const time = document.querySelector("[data-role='notification-time']");
    expect(time?.textContent?.length ?? 0).toBeGreaterThan(0);
  });

  test("默认收起只显示摘要；点条目展开、再点收起（问题卡只在展开时出现）", () => {
    const { store } = storeOf({ items: [itemOf("call-1")], loaded: true });
    render(<NotificationsPanelBody store={store} />);
    const head = elementOf("[data-role='list-row-head']", rowOf("call-1"));
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(rowOf("call-1").querySelector("[data-role='list-row-body']")).toBeNull();
    expect(screen.queryByRole("button", { name: "提交" })).toBeNull();

    toggleRow("call-1");
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(rowOf("call-1").querySelector("[data-role='list-row-body']")).toBeTruthy();
    expect(screen.getByRole("button", { name: "提交" })).toBeDefined();

    toggleRow("call-1");
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "提交" })).toBeNull();
  });

  test("标题在固定页头里，列表在滚动的内容列里（长表单滚得动）", () => {
    const { store } = storeOf({ items: [itemOf("call-1")], loaded: true });
    render(<NotificationsPanelBody store={store} />);
    const panel = elementOf("[data-role='notifications-panel']");
    // 根只包两层：固定页头（标题 / 刷新）与滚动层（内容列）；页头不在滚动层里。
    expect(panel.children).toHaveLength(2);
    const heading = panel.querySelector("[data-role='page-heading']");
    if (heading === null) throw new Error("面板没有页头");
    expect(heading.contains(screen.getByText("通知"))).toBe(true);
    const scroller = panel.querySelector("[data-role='page-scroll']");
    if (scroller === null) throw new Error("面板没有滚动容器");
    expect(scroller.className.length).toBeGreaterThan(0);
    expect(scroller.contains(heading)).toBe(false);
    expect(scroller.contains(rowOf("call-1"))).toBe(true);
  });

  test("按条目自带的工作区分组：同组的提问与审批同列，没有 workpaceId 的归「其他」", () => {
    const { store } = storeOf({
      items: [
        itemOf("n-1", { workspaceId: "w-1", workspaceTitle: "工作区甲" }),
        { ...APPROVAL, workspaceId: "w-1", workspaceTitle: "工作区甲" },
        itemOf("n-2", {
          workspaceId: "w-2",
          workspaceTitle: "工作区乙",
          read: true,
          state: "answered",
        }),
        itemOf("n-3", { read: true, state: "answered" }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    // 组按第一次出现的顺序排；「其他」最后。
    expect(groupHeadOf("工作区甲")).toBe("工作区甲2");
    expect(groupHeadOf("工作区乙")).toBe("工作区乙1");
    expect(groupHeadOf("其他")).toBe("其他1");
    expect(rowIdsInGroup("工作区甲")).toEqual(["n-1", APPROVAL.id]);
    expect(rowIdsInGroup("工作区乙")).toEqual(["n-2"]);
    expect(rowIdsInGroup("其他")).toEqual(["n-3"]);
    expect(rowIds()).toEqual(["n-1", APPROVAL.id, "n-2", "n-3"]);
  });

  test("工作区没有标题时用 workspaceId 当组名；全都没有工作区时只剩一组「其他」", () => {
    const first = storeOf({
      items: [itemOf("n-1", { workspaceId: "w-9" }), itemOf("n-2", { workspaceId: "w-9" })],
      loaded: true,
    });
    const { unmount } = render(<NotificationsPanelBody store={first.store} />);
    expect(groupHeadOf("w-9")).toBe("w-92");
    unmount();
    const second = storeOf({ items: [itemOf("n-1"), itemOf("n-2")], loaded: true });
    render(<NotificationsPanelBody store={second.store} />);
    expect(document.querySelectorAll("[data-role='list-group']")).toHaveLength(1);
    expect(groupHeadOf("其他")).toBe("其他2");
  });

  test("单选题：未答前不能提交（按钮禁用 + 提示），选一项后提交，答案是 wire 形状", async () => {
    const { calls, store } = storeOf({
      items: [
        itemOf("call-1", {
          questions: [
            {
              id: "q1",
              header: "发布",
              question: "要发布吗？",
              options: [{ label: "先别发" }, { label: "发布 (推荐)", description: "推到主干" }],
            },
          ],
        }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    toggleRow("call-1");
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "提交" });
    expect(submit.disabled).toBe(true);
    expect(screen.getByText("至少答一题（没答的按跳过）")).toBeDefined();
    // 题头：header 小字 + 题目，选项是序号方块 + 推荐徽标
    expect(questionOf("q1").textContent).toContain("发布");
    const recommend = screen.getByRole("radio", { name: "发布" });
    expect(recommend.textContent).toContain("推荐");
    expect(recommend.textContent).toContain("推到主干");
    fireEvent.click(screen.getByRole("radio", { name: "先别发" }));
    expect(submit.disabled).toBe(false);
    expect(screen.queryByText("至少答一题（没答的按跳过）")).toBeNull();
    fireEvent.click(submit);
    await waitFor(() => {
      expect(calls).toContain('answer:call-1:[{"id":"q1","selected":["先别发"]}]');
    });
  });

  test("多题：所有题从上到下铺开（各题同时可选可自定义），提交时汇总成一份 answers", async () => {
    const { calls, store } = storeOf({
      items: [
        itemOf("call-2", {
          questions: [
            {
              id: "q1",
              header: "检查",
              question: "要跑哪些检查？",
              multiSelect: true,
              options: [{ label: "单测" }, { label: "lint" }],
            },
            { id: "q2", question: "还有什么要说的？" },
          ],
        }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    toggleRow("call-2");
    // 两题同时在页面上（不再一次只显示一题）。
    expect(questionOf("q1")).toBeDefined();
    expect(questionOf("q2")).toBeDefined();
    // 第一题多选两项，第二题（无选项）填自定义文本。
    fireEvent.click(screen.getByRole("checkbox", { name: "单测" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "lint" }));
    fireEvent.change(textareaOf("q2"), { target: { value: "先别动主干" } });
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    await waitFor(() => {
      expect(calls).toContain(
        'answer:call-2:[{"id":"q1","selected":["单测","lint"]},{"id":"q2","selected":[],"custom":"先别动主干"}]',
      );
    });
  });

  test("每道题：题头与控件在同一个 Fieldset 里（题头到控件的间距由 Fieldset 的 gap 统一给）", () => {
    const { store } = storeOf({
      items: [
        itemOf("call-9", {
          questions: [
            { id: "q1", question: "选择题", options: [{ label: "甲" }] },
            { id: "q2", question: "自由输入题" },
          ],
        }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    toggleRow("call-9");
    // 有选项的题：legend（题头）+ 选项组，两个直接子元素。
    const choice = questionOf("q1");
    expect(choice.querySelector("legend")?.textContent).toBe("选择题");
    expect(choice.children[1]?.getAttribute("data-role")).toBe("choice-group");
    // 无选项的题：legend（题头）+ 自由输入（textarea），同样两个直接子元素；控件自己不带外边距，
    // 间距只由 Fieldset 的 gap 给，所以两类题的题头到控件距离一致（选择题不多出一截）。
    const free = questionOf("q2");
    expect(free.querySelector("legend")?.textContent).toBe("自由输入题");
    expect(free.children[1]?.tagName).toBe("TEXTAREA");
  });

  test("未答的题按跳过提交（只给空答案），答了的题照它的选择", async () => {
    const { calls, store } = storeOf({
      items: [
        itemOf("call-3", {
          questions: [
            { id: "q1", question: "第一题", options: [{ label: "甲" }, { label: "乙" }] },
            { id: "q2", question: "第二题", options: [{ label: "丙" }] },
          ],
        }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    toggleRow("call-3");
    fireEvent.click(screen.getByRole("radio", { name: "乙" }));
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    await waitFor(() => {
      expect(calls).toContain(
        'answer:call-3:[{"id":"q1","selected":["乙"]},{"id":"q2","selected":[]}]',
      );
    });
  });

  test("一题都没答：提交禁用并说明，点了也不提交；答了任意一题就解锁", () => {
    const { calls, store } = storeOf({
      items: [
        itemOf("call-4", {
          questions: [
            { id: "q1", question: "第一题", options: [{ label: "甲" }] },
            { id: "q2", question: "第二题" },
          ],
        }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    toggleRow("call-4");
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "提交" });
    expect(submit.disabled).toBe(true);
    expect(screen.getByText("至少答一题（没答的按跳过）")).toBeDefined();
    fireEvent.click(submit);
    expect(calls.filter((call) => call.startsWith("answer:"))).toEqual([]);
    fireEvent.click(screen.getByRole("radio", { name: "甲" }));
    expect(submit.disabled).toBe(false);
    expect(screen.queryByText("至少答一题（没答的按跳过）")).toBeNull();
  });

  test("忽略与标为已读：各调一次写口", async () => {
    const { calls, store } = storeOf({ items: [itemOf("call-6")], loaded: true });
    render(<NotificationsPanelBody store={store} />);
    toggleRow("call-6");
    fireEvent.click(screen.getByRole("button", { name: "忽略" }));
    await waitFor(() => {
      expect(calls).toContain("ignore:call-6");
    });
    fireEvent.click(screen.getByRole("button", { name: "标为已读" }));
    await waitFor(() => {
      expect(calls).toContain("read:call-6");
    });
  });

  test("写失败：原因留在行内（aria alert），不当成成功", async () => {
    const { store } = storeOf({ items: [itemOf("call-7")], loaded: true });
    store.ignore = async () => {
      throw new Error("通知已关闭");
    };
    render(<NotificationsPanelBody store={store} />);
    toggleRow("call-7");
    fireEvent.click(screen.getByRole("button", { name: "忽略" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("忽略失败");
    });
    expect(screen.getByRole("alert").textContent).toContain("通知已关闭");
  });

  test("待批审批条目：摘要给工具名 + reason + 会话 + 待批准，展开给「打开会话 / 拒绝 / 批准一次」三个按钮", () => {
    const opened: string[] = [];
    const { store } = storeOf({ items: [APPROVAL], loaded: true });
    render(
      <NotificationsPanelBody
        store={store}
        onOpenSession={(sessionId) => {
          opened.push(sessionId);
        }}
      />,
    );
    expect(screen.getByText("bash")).toBeDefined();
    expect(screen.getByText("要执行 rm -rf build")).toBeDefined();
    expect(screen.getByText("会话: s-1")).toBeDefined();
    expect(screen.getByText("待批准")).toBeDefined();
    // 审批条目也默认收起：展开才给入口。
    expect(screen.queryByRole("button", { name: "打开会话" })).toBeNull();
    expect(screen.queryByRole("button", { name: "批准一次" })).toBeNull();
    toggleRow(APPROVAL.id);
    expect(screen.getByRole("button", { name: "拒绝" })).toBeDefined();
    expect(screen.getByRole("button", { name: "批准一次" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "打开会话" }));
    expect(opened).toEqual(["s-1"]);
  });

  test("审批：点「批准一次」调 decideApproval（allowed-once），在途时三按钮禁用", async () => {
    const { calls, store } = storeOf({ items: [APPROVAL], loaded: true });
    const gate: { settle?: () => void } = {};
    store.decideApproval = async (item, decision) => {
      calls.push(`decide:${item.id}:${decision}`);
      await new Promise<void>((resolve) => {
        gate.settle = resolve;
      });
    };
    render(<NotificationsPanelBody store={store} onOpenSession={() => {}} />);
    toggleRow(APPROVAL.id);
    const approve = screen.getByRole<HTMLButtonElement>("button", { name: "批准一次" });
    const reject = screen.getByRole<HTMLButtonElement>("button", { name: "拒绝" });
    const open = screen.getByRole<HTMLButtonElement>("button", { name: "打开会话" });
    expect([approve.disabled, reject.disabled, open.disabled]).toEqual([false, false, false]);
    fireEvent.click(approve);
    expect(calls).toContain(`decide:${APPROVAL.id}:allowed-once`);
    // 在途：整套按钮锁住（不重复提交）。
    await waitFor(() => {
      expect(approve.disabled).toBe(true);
    });
    expect(reject.disabled).toBe(true);
    expect(open.disabled).toBe(true);
    gate.settle?.();
    await waitFor(() => {
      expect(approve.disabled).toBe(false);
    });
  });

  test("审批：点「拒绝」调 decideApproval（rejected）；失败把原因留在行内（aria alert）", async () => {
    const { calls, store } = storeOf({ items: [APPROVAL], loaded: true });
    store.decideApproval = async (item, decision) => {
      calls.push(`decide:${item.id}:${decision}`);
      throw new Error("审批已被处理");
    };
    render(<NotificationsPanelBody store={store} />);
    toggleRow(APPROVAL.id);
    fireEvent.click(screen.getByRole("button", { name: "拒绝" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("审批失败");
    });
    expect(screen.getByRole("alert").textContent).toContain("审批已被处理");
    expect(calls).toContain(`decide:${APPROVAL.id}:rejected`);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "拒绝" }).disabled).toBe(false);
  });

  test("已决定 / 过期的审批条目只读：状态标签给结果，不给动作按钮（也不可展开）", () => {
    const { store } = storeOf({
      items: [
        {
          ...APPROVAL,
          id: "approval:done",
          state: "approved",
          decision: "allowed-once",
          read: true,
        },
        { ...APPROVAL, id: "approval:no", state: "rejected", decision: "rejected", read: true },
        { ...APPROVAL, id: "approval:gone", state: "expired", read: true },
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    expect(screen.getByText("已批准")).toBeDefined();
    expect(screen.getByText("已拒绝")).toBeDefined();
    expect(screen.getByText("已过期")).toBeDefined();
    for (const id of ["approval:done", "approval:no", "approval:gone"]) {
      // 不可展开：body 里没有任何动作按钮（列表行本身的容器仍在）。
      expect(rowOf(id).querySelectorAll("[data-role='list-row-body'] button")).toHaveLength(0);
    }
    expect(screen.queryByRole("button", { name: "批准一次" })).toBeNull();
    expect(screen.queryByRole("button", { name: "拒绝" })).toBeNull();
    expect(screen.queryByRole("button", { name: "打开会话" })).toBeNull();
  });

  test("筛选条：「只看未读」过滤掉已读项（审批未读时照样算），切回「全部」再放回来", () => {
    // 面板按快照顺序渲染（排序在 store）：这里给 store 会产出的顺序（待批 / 待答在前、组内时间倒序）。
    const { store } = storeOf({
      items: sortNotifications([
        itemOf("unread-1"),
        itemOf("read-1", { read: true, state: "answered" }),
        APPROVAL,
      ]),
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    expect(rowIds()).toEqual([APPROVAL.id, "unread-1", "read-1"]);
    fireEvent.click(screen.getByRole("radio", { name: /只看未读/u }));
    expect(rowIds()).toEqual([APPROVAL.id, "unread-1"]);
    fireEvent.click(screen.getByRole("radio", { name: /全部/u }));
    expect(rowIds()).toEqual([APPROVAL.id, "unread-1", "read-1"]);
  });

  test("已答只读：用同一套题目结构显示（选中高亮 + 自定义文本），不给提交 / 忽略 / 已读按钮", () => {
    const { store } = storeOf({
      items: [
        itemOf("answered-1", {
          state: "answered",
          read: true,
          questions: [
            {
              id: "q1",
              header: "发布",
              question: "要发布吗？",
              options: [{ label: "先别发" }, { label: "发布 (推荐)" }],
            },
            {
              id: "q2",
              question: "要跑哪些检查？",
              multiSelect: true,
              options: [{ label: "单测" }, { label: "lint" }],
            },
            { id: "q3", question: "还有什么要说的？" },
          ],
          answers: [
            { id: "q1", selected: ["先别发"] },
            { id: "q2", selected: ["单测"], custom: "再跑一遍" },
            { id: "q3", selected: [], custom: "先别动主干" },
          ],
        }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    expect(screen.getByText("已回答")).toBeDefined();
    // 已读的那条没有未读点。
    expect(rowOf("answered-1").getAttribute("data-unread")).toBe("false");
    expect(rowOf("answered-1").querySelector("[data-role='unread-dot']")).toBeNull();
    toggleRow("answered-1");
    // 三道题都在页面上，题头与控件是同一套结构（Fieldset + 选项行 / 文本框）。
    expect(questionOf("q1").querySelector("legend")?.textContent).toBe("发布要发布吗？");
    expect(questionOf("q1").querySelector("[data-role='choice-group']")).toBeTruthy();
    expect(questionOf("q3").querySelector("textarea")?.value).toBe("先别动主干");
    // 单选：选中的那一项高亮，且整组禁用不可改。
    const chosen = screen.getByRole<HTMLButtonElement>("radio", { name: "先别发" });
    expect(chosen.getAttribute("aria-checked")).toBe("true");
    expect(chosen.getAttribute("data-selected")).toBe("true");
    expect(chosen.disabled).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("radio", { name: "发布" }).getAttribute("aria-checked"),
    ).toBe("false");
    // 多选：勾选项高亮，自定义文本填在「输入你的答案」那一行（只读）。
    const checked = screen.getByRole<HTMLButtonElement>("checkbox", { name: "单测" });
    expect(checked.getAttribute("aria-checked")).toBe("true");
    expect(checked.disabled).toBe(true);
    expect(
      screen
        .getByRole<HTMLButtonElement>("checkbox", { name: "lint" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(questionOf("q2").querySelector("textarea")?.value).toBe("再跑一遍");
    expect(questionOf("q2").querySelector<HTMLTextAreaElement>("textarea")?.disabled).toBe(true);
    // 没有提交 / 忽略 / 已读按钮，也没有旧的「我的回答」纯文本块。
    expect(screen.queryByRole("button", { name: "提交" })).toBeNull();
    expect(screen.queryByRole("button", { name: "忽略" })).toBeNull();
    expect(screen.queryByText(/^q1:/u)).toBeNull();
  });

  test("跳过的题只读：题目不消失，选项全不选中并标一句「未作答」", () => {
    const { store } = storeOf({
      items: [
        itemOf("skipped-1", {
          state: "skipped",
          read: true,
          questions: [
            { id: "q1", question: "要发布吗？", options: [{ label: "先别发" }] },
            { id: "q2", question: "还有什么要说的？" },
          ],
          answers: [
            { id: "q1", selected: [] },
            { id: "q2", selected: [] },
          ],
        }),
      ],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    expect(screen.getByText("已跳过")).toBeDefined();
    toggleRow("skipped-1");
    // 两道题都在（跳过的题不消失），选项全不选中、文本框为空。
    expect(questionOf("q1").querySelector("legend")?.textContent).toBe("要发布吗？");
    expect(
      screen.getByRole<HTMLButtonElement>("radio", { name: "先别发" }).getAttribute("aria-checked"),
    ).toBe("false");
    expect(questionOf("q2").querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("");
    // 每题都标了「未作答」。
    expect(screen.getAllByText("未作答")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "提交" })).toBeNull();
  });

  test("已忽略 / 已关闭（没有 answers）：题目照旧显示，全部标「未作答」", () => {
    const { store } = storeOf({
      items: [itemOf("ignored-1", { state: "ignored", read: true })],
      loaded: true,
    });
    render(<NotificationsPanelBody store={store} />);
    expect(screen.getByText("已忽略")).toBeDefined();
    toggleRow("ignored-1");
    expect(questionOf("q1").querySelector("legend")?.textContent).toBe("问题 ignored-1？");
    expect(screen.getByText("未作答")).toBeDefined();
  });

  test("读失败：错误块显示原因，列表照旧可用", () => {
    const { store } = storeOf({
      items: [itemOf("call-8")],
      loaded: true,
      error: "连接断了",
    });
    render(<NotificationsPanelBody store={store} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("读取失败");
    expect(alert.textContent).toContain("连接断了");
    expect(rowIds()).toEqual(["call-8"]);
  });

  test("系统通知权限没开给请求按钮，点了就请求；已授权只提示开了", async () => {
    const first = storeOf({ items: [], loaded: true });
    const { unmount } = render(<NotificationsPanelBody store={first.store} />);
    fireEvent.click(screen.getByRole("button", { name: "开启桌面通知" }));
    await waitFor(() => {
      expect(first.calls).toContain("requestPermission");
    });
    unmount();
    const second = storeOf({ items: [], loaded: true }, { permission: "granted" });
    render(<NotificationsPanelBody store={second.store} />);
    expect(screen.getByText("桌面通知已开启")).toBeDefined();
    expect(screen.queryByRole("button", { name: "开启桌面通知" })).toBeNull();
  });
});

describe("入口上的未读标记", () => {
  test("有未读时是原版那一档黄点（StateDot warning：未读条目数），数字只给读屏", () => {
    const { store } = storeOf({
      items: [itemOf("unread-1"), itemOf("read-1", { read: true, state: "answered" }), APPROVAL],
      loaded: true,
    });
    render(<NotificationsUnreadBadge store={store} />);
    const marker = elementOf("[data-role='notifications-unread-badge']");
    expect(marker.querySelector("[data-role='state-dot']")?.getAttribute("data-state")).toBe(
      "warning",
    );
    expect(marker.textContent).toBe("2");
    // 不再是胶囊数字。
    expect(document.querySelector("[data-role='badge']")).toBeNull();
  });

  test("没有未读时不渲染", () => {
    const { store } = storeOf({
      items: [
        itemOf("read-1", { read: true, state: "answered" }),
        { ...APPROVAL, state: "approved", decision: "allowed-once", read: true },
      ],
      loaded: true,
    });
    render(<NotificationsUnreadBadge store={store} />);
    expect(document.querySelector("[data-role='notifications-unread-badge']")).toBeNull();
    expect(document.querySelector("[data-role='state-dot']")).toBeNull();
  });
});
