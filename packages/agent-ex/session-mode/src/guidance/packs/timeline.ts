// 任务树：timeline_* 的用法（上游实验包 timeline 的模型面；本部署的 timeline 取代了 Todo）。
//
// 常驻而不是按需：`timeline:planning` 每步都在要求用这几条工具，走按需门的话模型得先 describe 一次才调得到，
// 而规划动作往往发生在回合开头。
import type { ToolGroup } from "../types.ts";

export const TIMELINE_GROUP: ToolGroup = {
  key: "timeline",
  title: "任务树",
  injection: "init",
  guideline: "多步目标要建任务树跟踪进度、收尾前查下一步、或要读 / 回用户的任务讨论时加载它。",
  lines: [
    {
      when: "timeline_tree",
      text: "timeline_tree：`action: start` 新建一棵树（title 必填，2–5 个词、不超过 120 字；description 不超过 320 字；id 由宿主分配，不要自己填）；`action: select` 只带 id 选中已有树（不收 title / description）。",
    },
    {
      when: "timeline_tasks",
      text: "timeline_tasks：一次传一批改动（tree 默认选中的那棵，写入即选中）；新增要 id + title，更新只要 id + 改动字段，省略的任务与字段保持不变，整批原子生效。加分支时父与子同一批给；组的状态与进度由叶子推导，只有退役才配 `subtree: true` 连后代一起退。改 status / done / parent / weight，或进入 paused / blocked / retired 时必须带 note；`details` 用 2–4 句讲结果、证据、边界与对目标的影响。",
    },
    {
      when: "timeline_pull",
      text: "timeline_pull：收尾前查这个目标还剩什么——按优先级给出可做的叶子，没有可做就给出被阻塞的；paused 只计数不推荐。它只读，不选中树。",
    },
    {
      when: "timeline_read",
      text: "timeline_read：默认读选中的计划、讨论与最近三份报告；`task` 看单个任务的细节与讨论，`status`（含 unfinished）看一列叶子且不能与 task 同用；只带 `report` 或 `annotation` 时按 id 读那一份。",
    },
    {
      when: "timeline_reply",
      text: "timeline_reply：按讨论 id 回复（暂停 / 继续请求同样回这一处）；已保存的回复不能改写。",
    },
    {
      when: ["timeline_tree", "timeline_tasks", "timeline_pull", "timeline_read", "timeline_reply"],
      text: "跟踪多步任务用它，不要用 todo_write（本部署的时间线取代了 Todo，直接调会被拒）。标题写成结果导向的短语，note 说清结果或阻塞。",
    },
  ],
  // 上游这几条工具不带 `guidance`，没有 `tool:timeline_*` section 可丢；规划说明在 `timeline:planning`（通道改写）。
  drops: [],
  tools: [
    { tool: "timeline_tree", short: "新建或选中任务树" },
    { tool: "timeline_tasks", short: "按批更新任务节点与进度" },
    { tool: "timeline_pull", short: "收尾前查下一批该做或受阻的任务" },
    { tool: "timeline_read", short: "读任务树、讨论与最近的报告" },
    { tool: "timeline_reply", short: "回复任务讨论或暂停 / 继续请求" },
  ],
};
