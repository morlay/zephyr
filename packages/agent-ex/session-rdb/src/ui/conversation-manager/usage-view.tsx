// 统计视图：时间范围选择 + 二层维度（总览 / 按模型 / 按会话）。
//
// 一次全库聚合在宿主侧算（换范围才重新请求），维度切换本地折叠；失败用统一的反馈面给原因与重试。
// 控件：维度是同层级的**分段控件**（`SegmentedControl`，不是换视图的 `Tabs`——那是页头视图行的事），
// 放 `ListHeader` 的左格（`leading`）；范围 `Select` 与只看子代理 `Checkbox` 放最右的筛选组（`Filters`）；
// 数据区是 `ListGroup` + `ListRow`（每行标题 + 指标明细，**不画分组头**——维度名已经写在卡头，重名是噪声），
// 空态是 `EmptyState`，读取中是 `Spinner`。
// 布局：列表页骨架（`ListContainer`）——顶区是 `ListHeader`（左格 `leading` = 维度分段控件，最右 `filters` = 范围 + 只看子代理），
// 数据区是 `ListContent`（唯一滚动区 `list-scroll` 里），读取中 / 空态在那层里居中；`data-usage-*` 都留在内容上；
// 行间分隔线与会话列表同一档（`rowItemStyle`）。
import {
  Checkbox,
  EmptyState,
  Filters,
  ListContainer,
  ListContent,
  ListGroup,
  ListHeader,
  ListRow,
  Row,
  Select,
  Spinner,
  Stack,
  SegmentedControl,
  Tag,
  Text,
  type SegmentedControlOption,
  type SelectOption,
} from "@morlay/zephyr-ui";
import type {
  SessionUsageBucket,
  SessionUsageRange,
  SessionUsageSessionRow,
  SessionUsageTotals,
  SessionUsageValue,
} from "@morlay/session-rdb/endpoint";
import type { ReactNode } from "react";
import { Feedback } from "../shared/feedback.tsx";
import { rowItemStyle } from "./conversation-manager-page.css.ts";
import { formatCount, formatPercent, formatTokens } from "./format.ts";
import type { ConversationManagerTranslate } from "./locales.ts";

// 统计视图按会话列出时的行数上限。
const USAGE_SESSION_ROWS = 20;

// 统计视图的二层维度。
export type UsageTab = "overview" | "models" | "sessions";

// 时间范围选项：默认本日，其后是本周（周一起算）与最近 N 天，「全部」放在最后。
const USAGE_RANGES: readonly SessionUsageRange[] = ["day", "week", "7d", "30d", "90d", "all"];

// 维度清单（分段控件的段序）。
const USAGE_TABS: readonly UsageTab[] = ["overview", "models", "sessions"];

// 范围按钮的文案。三种「最近 N 天」共用一条文案，N 就是那个范围的**语义本身**（键名自带数字，
// 所以这里按范围查表而不是把 N 再抄一遍）。
const ROLLING_LABELS: Readonly<Record<"7d" | "30d" | "90d", number>> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

// 范围按钮的文案。
function rangeLabel(range: SessionUsageRange, t: ConversationManagerTranslate): string {
  if (range === "all") return t("usage.range.all");
  if (range === "day") return t("usage.range.day");
  if (range === "week") return t("usage.range.week");
  return t("usage.range.days", { n: ROLLING_LABELS[range] });
}

// 一个用量单项：标签在上、值在下；单项之间横向排布。
interface UsageMetric {
  key: string;
  label: string;
  // 原始值：token 数、计数，或百分点（`percent` 项）。
  value: number;
  kind: "tokens" | "count" | "percent";
}

// 缓存命中率（百分点）：缓存输入占总输入（含缓存）的比例。
function cacheHitPercent(totals: SessionUsageTotals): number {
  const total = totals.inputTokens + totals.cacheReadTokens;
  if (total <= 0) return 0;
  return (totals.cacheReadTokens / total) * 100;
}

// 显示口径的单项：输入（含缓存）、缓存输入、命中率、输出、推理，以及活动计数（没有合计项）。
// 活动计数在按模型的行上不显示（事件没有模型归属）。
function usageMetrics(
  totals: SessionUsageTotals,
  t: ConversationManagerTranslate,
  options: { withActivity?: boolean } = {},
): UsageMetric[] {
  return [
    {
      key: "input",
      label: t("usage.inputWithCache"),
      value: totals.inputTokens + totals.cacheReadTokens,
      kind: "tokens",
    },
    {
      key: "cacheInput",
      label: t("usage.cacheInput"),
      value: totals.cacheReadTokens,
      kind: "tokens",
    },
    {
      key: "cacheRate",
      label: t("usage.cacheRate"),
      value: cacheHitPercent(totals),
      kind: "percent",
    },
    { key: "output", label: t("usage.output"), value: totals.outputTokens, kind: "tokens" },
    {
      key: "reasoning",
      label: t("usage.reasoning"),
      value: totals.reasoningTokens,
      kind: "tokens",
    },
    ...(options.withActivity === false
      ? []
      : [
          { key: "turns", label: t("usage.turns"), value: totals.turns, kind: "count" as const },
          { key: "steps", label: t("usage.steps"), value: totals.steps, kind: "count" as const },
          {
            key: "userInputs",
            label: t("usage.userInputs"),
            value: totals.userInputs,
            kind: "count" as const,
          },
          {
            key: "toolCalls",
            label: t("usage.toolCalls"),
            value: totals.toolCalls,
            kind: "count" as const,
          },
        ]),
  ];
}

// 折叠行的排序口径（不显示）：输入（含缓存）+ 输出。
function sortWeight(totals: SessionUsageTotals): number {
  return totals.inputTokens + totals.cacheReadTokens + totals.outputTokens;
}

interface UsageListRow {
  key: string;
  label: string;
  totals: SessionUsageTotals;
  // 子代理派生会话的行（按会话维度才有此维度）。
  subagent?: boolean;
}

function emptyTotals(): SessionUsageTotals {
  return {
    turns: 0,
    steps: 0,
    userInputs: 0,
    toolCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  };
}

// 把桶按一个键折叠成行并按用量降序（按模型维度用它：人类的桶与子代理的桶折进同一行）。
function foldBuckets(
  buckets: readonly SessionUsageBucket[],
  keyOf: (bucket: SessionUsageBucket) => string,
): UsageListRow[] {
  const folded = new Map<string, SessionUsageTotals>();
  for (const bucket of buckets) {
    const key = keyOf(bucket);
    const previous = folded.get(key) ?? emptyTotals();
    folded.set(key, {
      turns: previous.turns,
      steps: previous.steps,
      userInputs: previous.userInputs,
      toolCalls: previous.toolCalls,
      inputTokens: previous.inputTokens + bucket.inputTokens,
      outputTokens: previous.outputTokens + bucket.outputTokens,
      cacheReadTokens: previous.cacheReadTokens + bucket.cacheReadTokens,
      reasoningTokens: previous.reasoningTokens + bucket.reasoningTokens,
      totalTokens: previous.totalTokens + bucket.totalTokens,
    });
  }
  const rows: UsageListRow[] = [...folded].map(([key, totals]) => ({ key, label: key, totals }));
  return rows.sort((left, right) => sortWeight(right.totals) - sortWeight(left.totals));
}

// 一行用量：标题在上（子代理行另带标记），下面是横向排布的指标明细。
function UsageRow({
  rowKey,
  label,
  totals,
  t,
  subagent,
  withActivity = true,
}: {
  rowKey: string;
  label: string;
  totals: SessionUsageTotals;
  t: ConversationManagerTranslate;
  subagent?: boolean | undefined;
  withActivity?: boolean | undefined;
}): ReactNode {
  return (
    <div
      className={rowItemStyle}
      data-usage-key={rowKey}
      {...(subagent === undefined ? {} : { "data-subagent": subagent ? "true" : "false" })}
    >
      <ListRow
        itemId={rowKey}
        title={
          <Row as="span" gap={8} align="center" grow>
            <Text size="md" tone="secondary" truncate>
              {label}
            </Text>
            {subagent === true ? <Tag tone="quiet">{t("subagent")}</Tag> : null}
          </Row>
        }
      >
        <Row gap="wide" wrap>
          {usageMetrics(totals, t, { withActivity }).map((metric) => (
            <Stack
              key={metric.key}
              data-usage-cell={metric.key}
              data-usage-value={metric.value}
              gap={2}
            >
              <Text size="sm" tone="tertiary">
                {metric.label}
              </Text>
              <Text size="lg" weight="medium" tabular>
                {metric.kind === "percent"
                  ? formatPercent(metric.value)
                  : metric.kind === "count"
                    ? formatCount(metric.value)
                    : formatTokens(metric.value)}
              </Text>
            </Stack>
          ))}
        </Row>
      </ListRow>
    </div>
  );
}

function UsageList({
  rows,
  t,
  withActivity = true,
}: {
  rows: readonly UsageListRow[];
  t: ConversationManagerTranslate;
  withActivity?: boolean | undefined;
}): ReactNode {
  if (rows.length === 0) {
    return (
      <Row grow justify="center" align="center" data-usage-status="empty">
        <EmptyState title={t("usage.empty")} />
      </Row>
    );
  }
  return (
    // 不画分组头：维度名已在卡头的分段控件上，再写一遍是重名噪声。
    <ListGroup>
      {rows.map((row) => (
        <UsageRow
          key={row.key}
          rowKey={row.key}
          label={row.label}
          totals={row.totals}
          t={t}
          {...(row.subagent === undefined ? {} : { subagent: row.subagent })}
          withActivity={withActivity}
        />
      ))}
    </ListGroup>
  );
}

// 总览：全部与「其中子代理」两行，与列表行同形。
function UsageOverview({
  report,
  t,
}: {
  report: SessionUsageValue;
  t: ConversationManagerTranslate;
}): ReactNode {
  return (
    // 总览也不画分组头（维度名就是它）：直接两行——全部会话与其中子代理。
    <ListGroup>
      <UsageRow rowKey="all" label={t("usage.all")} totals={report.totals} t={t} />
      <UsageRow rowKey="subagent" label={t("usage.subagentOnly")} totals={report.subagent} t={t} />
    </ListGroup>
  );
}

// 范围下拉的选项：值就是范围本身，文案按同一张表翻。
function rangeOptions(t: ConversationManagerTranslate): SelectOption[] {
  return USAGE_RANGES.map((range) => ({ value: range, label: rangeLabel(range, t) }));
}

// 下拉回来的值是不是一个已知范围（`Select` 给 `string | null`）。
function isUsageRange(value: string | null): value is SessionUsageRange {
  return value !== null && (USAGE_RANGES as readonly string[]).includes(value);
}

export interface UsageViewProps {
  report: SessionUsageValue | null;
  loading: boolean;
  error: string | null;
  tab: UsageTab;
  onTab: (tab: UsageTab) => void;
  range: SessionUsageRange;
  onRange: (range: SessionUsageRange) => void;
  // 失败横幅的重试：重拉当前范围。
  onRetry: () => void;
  onlySubagents: boolean;
  onOnlySubagents: (next: boolean) => void;
  t: ConversationManagerTranslate;
}

// 统计视图：维度分段控件（左）+ 范围 Select / 只看子代理 Checkbox（最右）+ 数据区。
export function UsageView({
  report,
  loading,
  error,
  tab,
  onTab,
  range,
  onRange,
  onRetry,
  onlySubagents,
  onOnlySubagents,
  t,
}: UsageViewProps): ReactNode {
  const segments: readonly SegmentedControlOption<UsageTab>[] = USAGE_TABS.map((item) => ({
    value: item,
    label: t(
      item === "overview"
        ? "usage.overview"
        : item === "models"
          ? "usage.models"
          : "usage.sessions",
    ),
  }));
  const rows: readonly UsageListRow[] =
    report === null || tab === "overview"
      ? []
      : tab === "models"
        ? foldBuckets(
            report.buckets,
            (bucket) =>
              (bucket.provider ?? t("usage.unknownModel")) +
              " / " +
              (bucket.model ?? t("usage.unknownModel")),
          )
        : report.sessions
            // 子代理会话单个用量小，混排时会被行数上限挤掉：给一个只看它们的开关。
            .filter((row: SessionUsageSessionRow) => !onlySubagents || row.subagent)
            .map((row) => ({
              key: row.sessionId,
              label: row.title ?? row.sessionId,
              totals: row,
              subagent: row.subagent,
            }))
            .sort((left, right) => sortWeight(right.totals) - sortWeight(left.totals))
            .slice(0, USAGE_SESSION_ROWS);
  return (
    <ListContainer
      data-usage-view={tab}
      data-usage-range={range}
      aria-busy={loading ? "true" : undefined}
      header={
        <ListHeader
          leading={
            <SegmentedControl
              label={t("usage.dimension")}
              value={tab}
              options={segments}
              onChange={onTab}
            />
          }
          filters={
            <Filters label={t("usage.filters")}>
              <Row gap={8} align="center" fixed data-filter="usage-range">
                <Text size="sm" tone="tertiary">
                  {t("usage.range")}
                </Text>
                <Select
                  label={t("usage.range")}
                  value={range}
                  options={rangeOptions(t)}
                  onChange={(next) => {
                    if (isUsageRange(next)) onRange(next);
                  }}
                />
              </Row>
              {tab === "sessions" ? (
                <Row gap={8} align="center" fixed data-filter="usage-subagents">
                  <Checkbox
                    label={t("usage.onlySubagents")}
                    checked={onlySubagents}
                    onChange={onOnlySubagents}
                  />
                </Row>
              ) : null}
            </Filters>
          }
        />
      }
    >
      <ListContent>
        {loading ? (
          <Row grow justify="center" align="center" gap={8} data-usage-status="loading">
            <Spinner label={t("usage.loading")} />
            <Text as="p" size="md" tone="tertiary">
              {t("usage.loading")}
            </Text>
          </Row>
        ) : null}
        {error === null ? null : (
          <Feedback
            tone="failure"
            source="usage"
            text={error}
            retry={{ label: t("retry"), onRetry }}
          />
        )}
        {report === null ? null : tab === "overview" ? (
          <UsageOverview report={report} t={t} />
        ) : (
          <UsageList rows={rows} t={t} withActivity={tab === "sessions"} />
        )}
      </ListContent>
    </ListContainer>
  );
}
