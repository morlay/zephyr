// 通知面板：一条 `items` 列表按 `kind` 分支渲染（提问 / 审批同列），按条目自带的工作区分组（Inbox 式）。
//
// 布局：顶部标题行（标题 + 刷新）、筛选条（全部 / 只看未读）、权限提示条，下面是一块块 `ListGroup`——
// 每块是一个工作区（宿主写进条目的 `workspaceId` / `workspaceTitle`，空归「其他」）。每条是一行 `ListRow`：
// 默认收起只显示摘要（未读点 / 摘要 / 会话 / 状态 / 时间），点开展开正文——提问待答的把每道题从上到下依次铺开
// （`header` 小字 + 题目 + 选项行 / 自定义输入，版式照上游 `ui-user-questions`），底部统一给「提交 / 忽略 /
// 标为已读」（没答的题按跳过提交）；只读的提问只读看答案；审批条目待批时展开给「打开会话 / 拒绝 / 批准一次」，
// 已决定 / 过期只读看结果（状态标签）。
//
// 视觉全在 `@morlay/zephyr-ui` 的组件与布局原语里：本文件只组合、不写样式。
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import {
  Button,
  ChoiceGroup,
  EmptyState,
  Fieldset,
  IconRefreshOutlineRegular,
  ListGroup,
  ListRow,
  MultilineField,
  Row,
  SegmentedControl,
  Stack,
  Tag,
  Text,
  recommendedLabelOf,
  type TagTone,
} from "@morlay/zephyr-ui";
import type {
  ApprovalNotificationItem,
  QuestionNotificationItem,
} from "@morlay/notifications/endpoint";
import type { ApprovalDecision } from "@morlay/notifications/contract";
import { zh, type NotificationsLocaleKey } from "./locales.ts";
import type { NotificationsTranslate } from "./notifications-locales.contribution.ts";
import { summaryOf, unreadCountOf } from "./notifications.store.ts";
import {
  messageOf,
  notificationGroupsOf,
  type NotificationAnswerItem,
  type NotificationQuestion,
  type NotificationsStoreFace,
} from "./view-props.ts";

// 纯展示组件在测试里也是直接渲染的（不经容器），所以翻译座缺省取中文那份字典。
const fallbackTranslate: NotificationsTranslate = (key: NotificationsLocaleKey) => zh[key];

// 只读态的题目卡：禁用不可改，回调不会触发（给一个稳定引用占位）。
const NO_CHANGE = (): void => {};

/** 一题的草稿回答（提交前攒在本地）。 */
interface QuestionDraft {
  readonly selected: readonly string[];
  readonly custom: string;
}

const EMPTY_DRAFT: QuestionDraft = { selected: [], custom: "" };

/** 这一题作答了没有（选了一项或填了自定义文本）；没答的题提交时按跳过（空答案）。 */
function answered(draft: QuestionDraft): boolean {
  return draft.selected.length > 0 || draft.custom.trim() !== "";
}

/** 筛选条的两档：全部，还是只看未读。 */
type ListFilter = "all" | "unread";

/** 面板正文的 props。 */
export interface NotificationsPanelProps {
  /** store 面（容器注入真实现，用例给替身）。 */
  readonly store: NotificationsStoreFace;
  /** 翻译座（容器注入；纯展示组件缺省用中文字典）。 */
  readonly t?: NotificationsTranslate | undefined;
  /** 「打开会话」入口：点了去那个会话（审批卡在那里）。 */
  readonly onOpenSession?: ((sessionId: string) => void) | undefined;
}

// 提问条目的状态 → 字典键（五态都在内）。
const QUESTION_STATE_LABEL: Readonly<Record<QuestionNotificationItem["state"], NotificationsLocaleKey>> = {
  pending: "statePending",
  answered: "stateAnswered",
  skipped: "stateSkipped",
  ignored: "stateIgnored",
  closed: "stateClosed",
};

// 提问条目的状态 → 标签配色：待答要人注意、其余逐档变轻。
const QUESTION_STATE_TONE: Readonly<Record<QuestionNotificationItem["state"], TagTone>> = {
  pending: "info",
  answered: "outline",
  skipped: "outline",
  ignored: "quiet",
  closed: "quiet",
};

// 审批条目的状态 → 字典键。
const APPROVAL_STATE_LABEL: Readonly<Record<ApprovalNotificationItem["state"], NotificationsLocaleKey>> = {
  pending: "approvalPending",
  approved: "stateApproved",
  rejected: "stateRejected",
  expired: "stateExpired",
};

// 审批条目的状态 → 标签配色：待批醒目、结果次之、过期最轻。
const APPROVAL_STATE_TONE: Readonly<Record<ApprovalNotificationItem["state"], TagTone>> = {
  pending: "warning",
  approved: "info",
  rejected: "outline",
  expired: "quiet",
};

/**
 * 通知面板的正文（座位渲染的就是它，用例也直接渲染它）。
 * @param props - store 面、翻译座与打开会话入口。
 * @returns 面板元素树。
 */
export function NotificationsPanelBody({
  store,
  t = fallbackTranslate,
  onOpenSession,
}: NotificationsPanelProps): ReactNode {
  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.snapshot(),
  );
  const [filter, setFilter] = useState<ListFilter>("all");
  const [permission, setPermission] = useState(() => store.permission());

  // 挂载时拉一次：轮询行在后台也会拉，但面板不该等第一个间隔。
  useEffect(() => {
    void store.refresh();
  }, [store]);

  const { items, loaded, error } = snapshot;
  const visible = filter === "unread" ? items.filter((item) => !item.read) : items;
  const count = unreadCountOf(snapshot);
  const groups = notificationGroupsOf(visible, t("otherWorkspace"));
  const total = items.length;

  const askPermission = (): void => {
    void (async () => {
      await store.requestPermission();
      setPermission(store.permission());
    })();
  };

  return (
    <Stack fill data-role="notifications-panel">
      <Stack scroll pad="page" gap={24}>
        <Row gap={8} align="start" justify="between">
          <Stack gap={2}>
            <Text as="h1" size="lg" weight="medium">
              {t("title")}
            </Text>
            <Text as="p" size="sm" tone="tertiary">
              {t("panelDescription")}
            </Text>
          </Stack>
          <Button
            variant="outline"
            icon={<IconRefreshOutlineRegular />}
            onClick={() => {
              void store.refresh();
            }}
          >
            {t("refresh")}
          </Button>
        </Row>

        <Row gap={12} align="center" justify="between" wrap>
          <SegmentedControl<ListFilter>
            label={t("filterLabel")}
            value={filter}
            options={[
              { value: "all", label: `${t("filterAll")} (${String(total)})` },
              { value: "unread", label: `${t("onlyUnread")} (${String(count)})` },
            ]}
            onChange={setFilter}
          />
        </Row>

        <PermissionBar permission={permission} t={t} onRequest={askPermission} />

        {error === undefined ? null : (
          <div data-role="panel-error" role="alert">
            <Text as="p" size="sm" tone="danger">{`${t("loadFailed")}: ${error}`}</Text>
          </div>
        )}

        {groups.length === 0 ? (
          <ListGroup>
            <EmptyState title={loaded ? t("empty") : t("loading")} />
          </ListGroup>
        ) : (
          groups.map((group) => (
            <ListGroup key={group.key} title={group.title} meta={String(group.count)}>
              {group.entries.map((item) =>
                item.kind === "approval" ? (
                  <ApprovalRow
                    key={item.id}
                    item={item}
                    store={store}
                    t={t}
                    onOpenSession={onOpenSession}
                  />
                ) : (
                  <QuestionRow key={item.id} item={item} store={store} t={t} />
                ),
              )}
            </ListGroup>
          ))
        )}
      </Stack>
    </Stack>
  );
}

// 系统通知权限那一条：已授权只说开了；未授权给请求按钮（请求要用户手势，不能自动做）。
function PermissionBar({
  permission,
  t,
  onRequest,
}: {
  readonly permission: ReturnType<NotificationsStoreFace["permission"]>;
  readonly t: NotificationsTranslate;
  readonly onRequest: () => void;
}): ReactNode {
  if (permission === "granted") {
    return (
      <Text size="sm" tone="tertiary">
        {t("systemGranted")}
      </Text>
    );
  }
  if (permission === "unsupported") {
    return (
      <Text size="sm" tone="tertiary">
        {t("systemUnsupported")}
      </Text>
    );
  }
  if (permission === "denied") {
    return (
      <Text size="sm" tone="tertiary">
        {t("systemDenied")}
      </Text>
    );
  }
  return (
    <Row gap={8} align="center" justify="between" boxed pad="card">
      <Text size="sm" tone="tertiary">
        {t("systemPrompt")}
      </Text>
      <Button variant="outline" onClick={onRequest}>
        {t("enableSystemNotifications")}
      </Button>
    </Row>
  );
}

// 一条审批条目（与提问同列）：摘要行给工具名 + reason + 会话 + 状态标签；待批时展开给动作——「批准一次」/「拒绝」
// 就地结算那条挂起请求，「打开会话」回会话的审批卡应答（两条路结算的是同一条挂起请求）。
// 已决定 / 过期只读看结果（状态标签），不给动作。
function ApprovalRow({
  item,
  store,
  t,
  onOpenSession,
}: {
  readonly item: ApprovalNotificationItem;
  readonly store: NotificationsStoreFace;
  readonly t: NotificationsTranslate;
  readonly onOpenSession: NotificationsPanelProps["onOpenSession"];
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = item.state === "pending";

  // 一次写调用：在途时整套按钮锁住，失败把原因留在行内（不藏 tooltip 里）。成功后 store 自己刷新列表，
  // 条目随刷新变成结果态——这里不做乐观状态。
  const decide = (decision: ApprovalDecision): void => {
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        await store.decideApproval(item, decision);
      } catch (cause: unknown) {
        setError(`${t("decideFailed")}: ${messageOf(cause)}`);
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <ListRow
      itemId={item.id}
      title={item.toolName}
      summary={item.reason}
      meta={
        <>
          <Text size="sm" tone="tertiary">{`${t("session")}: ${item.sessionId}`}</Text>
          <Tag tone={APPROVAL_STATE_TONE[item.state]}>{t(APPROVAL_STATE_LABEL[item.state])}</Tag>
        </>
      }
      unread={!item.read}
      expandable={pending}
      expanded={pending && open}
      onToggle={() => {
        setOpen((current) => !current);
      }}
    >
      {pending ? (
        <Row gap={12} align="center" justify="between" wrap>
          {/* 次要位置：「打开会话」回会话的审批卡应答（没有会话导航面时不渲染）。 */}
          {onOpenSession === undefined ? (
            <span />
          ) : (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                onOpenSession(item.sessionId);
              }}
            >
              {t("openSession")}
            </Button>
          )}
          <Row gap={12} align="center">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                decide("rejected");
              }}
            >
              {t("reject")}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                decide("allowed-once");
              }}
            >
              {t("approveOnce")}
            </Button>
          </Row>
        </Row>
      ) : null}

      {error === null ? null : (
        <div data-role="row-error" role="alert">
          <Text as="p" size="sm" tone="danger">
            {error}
          </Text>
        </div>
      )}
    </ListRow>
  );
}

// 一条提问条目：摘要行（未读点 / 摘要 / 会话 / 状态 / 时间）+ 展开的正文（待答把每道题铺开，其余只读）。
function QuestionRow({
  item,
  store,
  t,
}: {
  readonly item: QuestionNotificationItem;
  readonly store: NotificationsStoreFace;
  readonly t: NotificationsTranslate;
}): ReactNode {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<Readonly<Record<string, QuestionDraft>>>({});

  const pending = item.state === "pending";
  const questions = item.questions;

  const draftOf = (questionId: string): QuestionDraft => drafts[questionId] ?? EMPTY_DRAFT;

  // 一次写调用：写入在途时整套按钮锁住，失败把原因留在行内（不藏 tooltip 里）。
  const run = (action: () => Promise<void>, failed: string): void => {
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        await action();
      } catch (cause: unknown) {
        setError(`${failed}: ${messageOf(cause)}`);
      } finally {
        setBusy(false);
      }
    })();
  };

  // 整批提交：答了的题按它的选择 / 自定义文本，没答的按跳过（`{ selected: [] }`，与上游 `submittedAnswer` 同口径）。
  const answers = (): readonly NotificationAnswerItem[] =>
    questions.map((question) => {
      const draft = draftOf(question.id);
      if (!answered(draft)) return { id: question.id, selected: [] };
      const custom = draft.custom.trim();
      return {
        id: question.id,
        selected: draft.selected,
        ...(custom === "" ? {} : { custom }),
      };
    });

  // 一题都没答就没有可提交的：按钮禁用并说明（没答的题会按跳过提交）。
  const answeredAny = questions.some((question) => answered(draftOf(question.id)));

  // 只读态（已答 / 已跳过 / 已忽略 / 已关闭）：同一套题目结构显示，值从 answers 对回选项——
  // 答案里的值是提交时去掉推荐后缀的那个，按 `recommendedLabelOf` 的口径在选项里回找；找不到的忽略。
  const answerOf = new Map((item.answers ?? []).map((answer) => [answer.id, answer] as const));
  const readonlyDraftOf = (question: NotificationQuestion): QuestionDraft => {
    const answer = answerOf.get(question.id);
    if (answer === undefined) return EMPTY_DRAFT;
    return {
      selected: answer.selected.flatMap((value) => {
        const option = (question.options ?? []).find(
          (candidate) => recommendedLabelOf(candidate.label).label === value,
        );
        return option === undefined ? [] : [recommendedLabelOf(option.label).label];
      }),
      custom: answer.custom ?? "",
    };
  };

  return (
    <ListRow
      itemId={item.id}
      title={summaryOf(item, t)}
      summary={`${t("session")}: ${item.sessionId}`}
      meta={
        <>
          <Tag tone={QUESTION_STATE_TONE[item.state]}>{t(QUESTION_STATE_LABEL[item.state])}</Tag>
          <Text size="sm" tone="tertiary" tabular>
            <span data-role="notification-time">
              {new Date(item.createdAt).toLocaleString()}
            </span>
          </Text>
        </>
      }
      unread={!item.read}
      expandable
      expanded={open}
      onToggle={() => {
        setOpen((currentOpen) => !currentOpen);
      }}
    >
      {pending ? (
        <Stack gap={24}>
          {questions.map((question) => (
            <QuestionCard
              key={question.id}
              question={question}
              value={draftOf(question.id)}
              t={t}
              disabled={busy}
              onChange={(next) => {
                setDrafts((prev) => ({ ...prev, [question.id]: next }));
              }}
            />
          ))}

          <Row gap={12} align="center" justify="between" wrap>
            <Row gap={12} align="center">
              <Button
                variant="primary"
                disabled={busy || !answeredAny}
                onClick={() => {
                  run(() => store.answer(item.id, answers()), t("submitFailed"));
                }}
              >
                {busy ? t("submitting") : t("submit")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  run(() => store.ignore(item.id), t("ignoreFailed"));
                }}
              >
                {t("ignore")}
              </Button>
              {item.read ? null : (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    run(() => store.markRead(item.id), t("readFailed"));
                  }}
                >
                  {t("markRead")}
                </Button>
              )}
            </Row>
            <Text size="sm" tone="tertiary" role="status">
              {answeredAny ? "" : t("submitEmpty")}
            </Text>
          </Row>
        </Stack>
      ) : null}

      {!pending && questions.length > 0 ? (
        <Stack gap={24}>
          {questions.map((question) => (
            <QuestionCard
              key={question.id}
              question={question}
              value={readonlyDraftOf(question)}
              t={t}
              disabled
              readOnly
              onChange={NO_CHANGE}
            />
          ))}
        </Stack>
      ) : null}

      {error === null ? null : (
        <div data-role="row-error" role="alert">
          <Text as="p" size="sm" tone="danger">
            {error}
          </Text>
        </div>
      )}
    </ListRow>
  );
}

// 一道题的整块（题头 + 控件）：待答时可编辑；只读态（已答 / 已跳过 / 已忽略 / 已关闭）同一套结构、禁用不可改，
// 未作答（跳过 / 忽略）的题给一句「未作答」（题目不消失）。
function QuestionCard({
  question,
  value,
  t,
  disabled,
  readOnly = false,
  onChange,
}: {
  readonly question: NotificationQuestion;
  readonly value: QuestionDraft;
  readonly t: NotificationsTranslate;
  readonly disabled: boolean;
  readonly readOnly?: boolean;
  readonly onChange: (next: QuestionDraft) => void;
}): ReactNode {
  return (
    <Fieldset
      data-question={question.id}
      legend={
        <Stack gap={4}>
          {question.header === undefined || question.header === "" ? null : (
            <Text size="xs" tone="tertiary">
              {question.header}
            </Text>
          )}
          <Text size="lg" weight="medium">
            {question.question}
          </Text>
        </Stack>
      }
    >
      <QuestionFields question={question} value={value} t={t} disabled={disabled} onChange={onChange} />
      {readOnly && !answered(value) ? (
        <Text size="sm" tone="tertiary">
          {t("notAnswered")}
        </Text>
      ) : null}
    </Fieldset>
  );
}

// 一题的控件：有选项就是选项行组（含「输入你的答案」那一行），没选项就是一块自定义文本。
function QuestionFields({
  question,
  value,
  t,
  disabled,
  onChange,
}: {
  readonly question: NotificationQuestion;
  readonly value: QuestionDraft;
  readonly t: NotificationsTranslate;
  readonly disabled: boolean;
  readonly onChange: (next: QuestionDraft) => void;
}): ReactNode {
  const options = question.options ?? [];
  if (options.length === 0) {
    return (
      <MultilineField
        rows={2}
        aria-label={`${t("customLabel")}: ${question.question}`}
        placeholder={t("customPlaceholder")}
        value={value.custom}
        readOnly={disabled}
        onChange={(event) => {
          onChange({ selected: [], custom: event.currentTarget.value });
        }}
      />
    );
  }
  const multiple = question.multiSelect === true;
  return (
    <ChoiceGroup
      options={options.map((option) => ({
        value: recommendedLabelOf(option.label).label,
        label: option.label,
        ...(option.description === undefined ? {} : { description: option.description }),
      }))}
      value={value.selected}
      multiple={multiple}
      disabled={disabled}
      recommendedLabel={t("recommended")}
      custom={{
        value: value.custom,
        placeholder: t("customPlaceholder"),
        label: `${t("customLabel")}: ${question.question}`,
        // 单选时自定义文本顶掉选中的选项；多选两者并存（与上游同一口径）。
        onChange: (text) => {
          onChange({ selected: multiple ? value.selected : [], custom: text });
        },
      }}
      onChange={(next) => {
        onChange({ selected: next, custom: multiple ? value.custom : "" });
      }}
    />
  );
}
