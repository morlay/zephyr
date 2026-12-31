// 「对话管理」页面：已归档会话的搜索、归档 / 取消归档、导出、删除，以及导入为新会话与 token 用量统计。
//
// 一页里选中的行（**选择的上下文键 + id 集**）：上下文变了旧选择作废并被归一化掉（见页面里的 `selectionKey`）。
interface Selection {
  readonly key: string;
  readonly ids: ReadonlySet<string>;
}

// 空选择（模块级常量：空集不随渲染新建，`useMemo` 的依赖因此稳定）。
const EMPTY_IDS: ReadonlySet<string> = new Set<string>();

// 页面上只有**日常管理**与**读**两类动作（归档 / 取消归档 / 导出 / 删除 / 导入 / 统计）。修复、事件定位、
// 体检、整理数据都是**运维动作**（无前因、或会停掉所有 agent），全部留在端点，页面不给入口：
// 「修某一条」的前提是「知道它坏了」，而日常列表给不出这个前因。
//
// 两层视图（会话 / 统计）是 zephyr-ui 的 `Tabs`，且**地址是它的真源**：`/conversations` 与 `/conversations/stats`
// （见 `conversation-manager.route.ts`）——深链 `/conversations/stats` 直接开统计，切 tab 走 `push`（浏览器后退回到上一个视图）。
// 没装路由行时（路由面缺失）页面退化为本地 tab 状态、不写地址。
//
// 页面只读注入面（`t` + `ConversationManagerFace` + 可选 `route`），wire 与下载细节归 controller；列表的取数、
// 搜索防抖、分页、在途与失败保留旧行归 `useRowsQuery`，动作的提示 / 失败 / 在途归 `useActionFeedback`：
// 成功结果走顶部 `Toast`，失败与在途进度走同一套 `Feedback`，危险动作一律先确认（`Modal`）。
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  Button,
  Checkbox,
  EmptyState,
  Input,
  ListGroup,
  ListRow,
  Modal,
  PageLayout,
  Pagination,
  Row,
  Select,
  Spinner,
  Stack,
  Tabs,
  Tag,
  Text,
  Toast,
  Toolbar,
  VisuallyHidden,
  relativeTime,
  type SelectOption,
  type TabsOption,
  type ToolbarItem,
} from "@morlay/zephyr-ui";
import { Search, X } from "lucide-react";
import type { SessionUsageRange, SessionUsageValue } from "@morlay/session-rdb/endpoint";
import type { LibraryStatus, OrganizeStatus } from "../shape.ts";
import { useActionFeedback } from "../shared/action-feedback.ts";
import { Feedback } from "../shared/feedback.tsx";
import {
  bannerStyle,
  listScrollStyle,
  listStatusStyle,
  pageBodyStyle,
  rowItemStyle,
  rowStyle,
  searchInputStyle,
  viewTabsStyle,
} from "./conversation-manager-page.css.ts";
import { ConversationManagerRequestError } from "./conversation-manager.controller.ts";
import type {
  ConversationImportStage,
  ConversationManagerFace,
} from "./conversation-manager.controller.ts";
import { failureCopy, failureText } from "./failure.ts";
import type { ConversationsRoute, PageView } from "./conversation-manager.route.ts";
import type { ConversationManagerTranslate } from "./locales.ts";
import { organizeStageText } from "./organize-stage.ts";
import { humanBytesOf, opsActionsOf } from "./ops-actions.ts";

// 整理中的按钮文案：有阶段就写「正在整理：X · 已用 Ns」，没有就退回「整理中…」。
// 阶段来自宿主（异步作业），页面只负责把码翻成文案。
import { useRowsQuery } from "./rows-query.ts";
import type {
  ConversationArchivedFilter,
  ConversationRow,
  ConversationTimeFilter,
} from "./rows-query.ts";
import { UsageView } from "./usage-view.tsx";
import type { UsageTab } from "./usage-view.tsx";

// 页面 props：本包字典的翻译座 + 注入的动作 + 可选的路由面。
export interface ConversationManagerPageProps extends ConversationManagerFace {
  t: ConversationManagerTranslate;
  // 路由面（`?conversations.view`）：没有时页面退化为本地 tab 状态、不写地址。
  route?: ConversationsRoute | undefined;
}

// 行上显示的紧凑相对时间：上游分档（`RelativeTimeUnit`），文案在本包字典。
function timeLabel(updatedAt: number, now: number, t: ConversationManagerTranslate): string {
  const { unit, n } = relativeTime(updatedAt, now);
  return t(`time.${unit}`, { n });
}

// 时间下拉的选项（缺省「全部时间」在最前）。
function timeOptions(t: ConversationManagerTranslate): SelectOption[] {
  return [
    { value: "all", label: t("filter.time.all") },
    { value: "7d", label: t("filter.time.7d") },
    { value: "30d", label: t("filter.time.30d") },
  ];
}

// 归档状态下拉的选项。
function archivedOptions(t: ConversationManagerTranslate): SelectOption[] {
  return [
    { value: "all", label: t("filter.archived.all") },
    { value: "only", label: t("filter.archived.only") },
    { value: "unarchived", label: t("filter.archived.unarchived") },
  ];
}

// 下拉回来的值是不是一个已知的时间筛选（`Select` 给 `string | null`）。
function isTimeFilter(value: string | null): value is ConversationTimeFilter {
  return value === "all" || value === "7d" || value === "30d";
}

// 下拉回来的值是不是一个已知的归档筛选。
function isArchivedFilter(value: string | null): value is ConversationArchivedFilter {
  return value === "all" || value === "only" || value === "unarchived";
}

// 整屏居中的状态态：列表还没就绪 / 读列表失败——这两种时候页面没有别的内容可看。
function PageStatus({
  t,
  status,
  text,
  spinner = false,
  onRetry,
}: {
  t: ConversationManagerTranslate;
  status: "loading" | "failure";
  text: string;
  spinner?: boolean | undefined;
  // 读失败时唯一的自救入口：没有它，用户只能切视图或改搜索词才碰巧重试。
  onRetry?: (() => void) | undefined;
}): ReactNode {
  return (
    <PageLayout
      aria-label={t("title")}
      status={
        <Stack gap={12} align="center" data-status={status}>
          {spinner ? <Spinner label={text} /> : null}
          {status === "failure" ? (
            <Feedback
              tone="failure"
              source="rows"
              text={text}
              {...(onRetry === undefined ? {} : { retry: { label: t("retry"), onRetry } })}
            />
          ) : (
            <Text as="p" size="lg" tone="tertiary">
              {text}
            </Text>
          )}
        </Stack>
      }
    />
  );
}

export function ConversationManagerPage({
  t,
  route,
  listRows,
  archive,
  unarchive,
  remove,
  bulkDelete,
  exportZip,
  exportFiltered,
  importZip,
  importMany,
  loadUsage,
  organize,
  vacuum,
  libraryStatus,
}: ConversationManagerPageProps): ReactNode {
  const rowsQuery = useRowsQuery({ listRows }, t);
  const copy = useMemo(() => failureCopy(t), [t]);
  const describeFailure = useCallback((error: unknown) => failureText(error, copy), [copy]);
  const feedback = useActionFeedback(describeFailure);
  const [usageTab, setUsageTab] = useState<UsageTab>("overview");
  const [usageRange, setUsageRange] = useState<SessionUsageRange>("day");
  const [usageOnlySubagents, setUsageOnlySubagents] = useState(false);
  const [usage, setUsage] = useState<SessionUsageValue | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  // 数据整理：确认弹窗、在途标记与取消信号（整理是长任务，取消走 `POST /jobs/{jobId}/cancel`）。
  const [organizeConfirming, setOrganizeConfirming] = useState(false);
  // 整理作业的进度（异步作业：阶段 + 已用时由宿主回报，页面只渲染）。
  const [organizeStatus, setOrganizeStatus] = useState<OrganizeStatus | undefined>(undefined);
  // 库层面的状态（banner 与压缩入口都按它判）：进页读一次，动作完成后再读。
  const [libraryState, setLibraryState] = useState<LibraryStatus | undefined>(undefined);
  const [vacuumConfirming, setVacuumConfirming] = useState(false);
  const [vacuuming, setVacuuming] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const organizeAbort = useRef<AbortController | null>(null);
  const vacuumAbort = useRef<AbortController | null>(null);
  // 动作区的判据（banner / 压缩入口）：纯函数算，页面照着画。
  const ops = opsActionsOf(libraryState);
  const [confirming, setConfirming] = useState<ConversationRow | null>(null);
  const [bulkConfirming, setBulkConfirming] = useState(false);
  const [bulkArchiving, setBulkArchiving] = useState(false);
  // 多选的 id 集：行重拉后只保留仍在当前页里的那些（已删的行不该继续被选中）。
  const [selection, setSelection] = useState<Selection>({ key: "", ids: EMPTY_IDS });
  const [importStage, setImportStage] = useState<ConversationImportStage | null>(null);
  // 在途导入的取消把手：一个动作一个 controller，收口时清掉（否则「取消」会打到上一次的作业上）。
  const importAbort = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // 统计请求身份：只有最后发出的那次响应能落到界面上。
  const usageRequest = useRef(0);
  // 动作成功后焦点的落点：行会被重拉，按钮不是稳定的位置。
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [focusToken, setFocusToken] = useState(0);
  // 顶部横幅（成功结果）的已读位置：同文本重提要重启计时（key 用 seq）。
  const [toastSeen, setToastSeen] = useState(0);
  // 相对时间的分母：**这次取数的取样时刻**（`useRowsQuery` 在发请求那一拍取的），不是渲染时读的时钟。
  // 渲染期读 `Date.now()` 会让同一屏的行文案每次渲染都变，规则也直接拒（`react/purity`）；
  // 钉在取数上之后，「3 分钟前」是相对**这份列表**说的，行重拉（翻页 / 搜索 / 动作）时一起刷新。
  const now = rowsQuery.sampledAt;

  // 视图的真源是地址（路由面给读口与订阅）；没装路由行时退化为本地 state。
  const subscribeRoute = useCallback(
    (listener: () => void): (() => void) =>
      route === undefined ? () => undefined : route.subscribe(listener),
    [route],
  );
  const routedView = useSyncExternalStore(subscribeRoute, () => route?.view() ?? "sessions");
  const [localView, setLocalView] = useState<PageView>("sessions");
  const view: PageView = route === undefined ? localView : routedView;
  const selectView = useCallback(
    (next: PageView): void => {
      if (route === undefined) {
        setLocalView(next);
        return;
      }
      route.go(next);
    },
    [route],
  );

  // 统计是按时间范围在宿主侧聚合的：切到统计（含深链、浏览器后退）拉一次，换范围再拉一次；维度切换本地折叠。
  const requestUsage = useCallback(
    (range: SessionUsageRange): void => {
      const requestId = ++usageRequest.current;
      setUsageRange(range);
      setUsageLoading(true);
      setUsageError(null);
      void (async () => {
        try {
          const report = await loadUsage(range);
          if (requestId === usageRequest.current) setUsage(report);
        } catch (error: unknown) {
          if (requestId === usageRequest.current) setUsageError(describeFailure(error));
        } finally {
          if (requestId === usageRequest.current) setUsageLoading(false);
        }
      })();
    },
    [loadUsage, describeFailure],
  );

  // 看得见统计才拉数据：深链进页、点 tab、浏览器后退落到统计都走这一条。失败不自动重试（重试由失败面的按钮点），
  // 所以 `usageError` 非空时停在原地；换范围由 `requestUsage` 覆盖（它先清掉错误）。
  // 发起放进下一拍（与取数那条 effect 同一个写法）：effect 的同步阶段只判条件、不 setState。
  useEffect(() => {
    if (view !== "usage") return undefined;
    if (usage !== null || usageLoading || usageError !== null) return undefined;
    const timer = setTimeout(() => {
      requestUsage(usageRange);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [view, usage, usageLoading, usageError, usageRange, requestUsage]);

  useEffect(() => {
    if (focusToken === 0) return;
    headingRef.current?.focus();
  }, [focusToken]);

  const focusHeading = useCallback(() => {
    setFocusToken((token) => token + 1);
  }, []);

  // 选择的上下文键：视图 / 页码 / 搜索落地值 / 时间 / 归档 / 子代理任一变化都换一个键——翻页 / 切 tab /
  // 改筛选 / 后退切回都不带着看不见的选择走。
  const selectionKey = [
    view,
    String(rowsQuery.currentPage),
    rowsQuery.settledQuery,
    rowsQuery.timeFilter,
    rowsQuery.archivedFilter,
    rowsQuery.showSubagents ? "1" : "0",
  ].join("\u0000");
  // 上下文一换就把选择归一化成空（渲染期调整 state：React 立刻重渲染，不用 effect、也不会在回到旧上下文时复活）。
  if (selection.key !== selectionKey) {
    setSelection({ key: selectionKey, ids: EMPTY_IDS });
  }
  const pickedIds = selection.key === selectionKey ? selection.ids : EMPTY_IDS;

  // 当前页的行 id：行被删掉后从选择里剔除（否则批量条上的计数与动作指向不存在的行）。
  // 这是**派生状态**：有效选择集 = 当前上下文下的选择 ∩ 当前页的行，不 setState，也不需要 effect。
  const rowIds = useMemo(() => new Set(rowsQuery.rows.map((row) => row.id)), [rowsQuery.rows]);
  const selected = useMemo(
    () =>
      pickedIds.size === 0 ? pickedIds : new Set([...pickedIds].filter((id) => rowIds.has(id))),
    [pickedIds, rowIds],
  );

  // 改选择：写进当前上下文的那一份。
  const pick = (next: (previous: ReadonlySet<string>) => ReadonlySet<string>): void => {
    setSelection({ key: selectionKey, ids: next(pickedIds) });
  };

  const clearSelection = (): void => {
    setSelection({ key: selectionKey, ids: EMPTY_IDS });
  };

  const toggleSelect = (id: string): void => {
    pick((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const reloadRows = (): void => {
    void rowsQuery.reload();
  };

  // 一个行内动作：失败落到提示行，成功即重拉列表并把焦点收回标题。
  const runRowAction = (action: Promise<unknown>): void => {
    feedback.run(action, {
      onSuccess: () => {
        reloadRows();
        focusHeading();
      },
    });
  };

  // 批量归档：**不进本包**（归档的 owner 在 workspace 域），页面逐条调注入的归档动作，
  // 逐条收集失败再聚合成一条提示（哪一条没归档成功、为什么）。
  const runBulkArchive = (ids: readonly string[]): void => {
    const action = Promise.allSettled(ids.map((id) => archive(id))).then((results) => {
      const failed = results.flatMap((result, index) =>
        result.status === "rejected" ? [{ id: String(ids[index]), reason: result.reason }] : [],
      );
      const details = failed
        .map((item) => t("bulk.failed", { title: item.id, reason: describeFailure(item.reason) }))
        .join("；");
      feedback.notify(
        t("bulkArchive.done", { archived: results.length - failed.length, failed: failed.length }) +
          (details === "" ? "" : " " + details),
      );
      return results;
    });
    feedback.run(action, {
      onSuccess: () => {
        clearSelection();
        reloadRows();
        focusHeading();
      },
      onSettled: () => {
        setBulkArchiving(false);
      },
    });
  };

  // 批量删除：整批一次请求，逐条结果聚合成一条提示（失败的项带原因）；成功的行由重拉消失。
  const runBulkDelete = (ids: readonly string[]): void => {
    const action = bulkDelete(ids).then((value) => {
      const failed = value.items.filter((item) => !item.ok);
      const deleted = value.items.length - failed.length;
      const details = failed
        .map((item) =>
          t("bulk.failed", {
            title: item.sessionId,
            reason: failureText(new ConversationManagerRequestError("", item.code), copy),
          }),
        )
        .join("；");
      feedback.notify(
        t("bulk.done", { deleted, failed: failed.length }) + (details === "" ? "" : " " + details),
      );
      return value;
    });
    feedback.run(action, {
      onSuccess: () => {
        clearSelection();
        reloadRows();
        focusHeading();
      },
      onSettled: () => {
        setBulkConfirming(false);
      },
    });
  };

  // 批量导出：按当前筛选结果各下载一份；成败聚合成一句提示（失败条只有域码）。
  const runExportFiltered = (): void => {
    const action = exportFiltered(rowsQuery.filters).then((value) => {
      const failed = value.items.filter((item) => !item.ok);
      feedback.notify(
        t("exportFiltered.done", {
          exported: value.items.length - failed.length,
          failed: failed.length,
        }),
      );
      return value;
    });
    feedback.run(action, {
      onSuccess: () => {
        focusHeading();
      },
    });
  };

  // 库状态：进页读一次（banner / 压缩入口都按它判）；失败就不显示入口，不打扰用户。
  useEffect(() => {
    void (async () => {
      try {
        setLibraryState(await libraryStatus());
      } catch {
        setLibraryState(undefined);
      }
    })();
  }, [libraryStatus]);

  // 压缩数据库：确认之后提交独立作业（不停 agent，但期间不能发消息）。完成显示回收量。
  const runVacuum = (): void => {
    const controller = new AbortController();
    vacuumAbort.current = controller;
    setVacuuming(true);
    const action = vacuum({
      signal: controller.signal,
      onStage: (status) => setOrganizeStatus(status),
    }).then((value) => {
      feedback.notify(t("vacuum.done", { reclaimed: humanBytesOf(value.reclaimedBytes ?? 0) }));
      return value;
    });
    feedback.run(action, {
      onSuccess: () => {
        void libraryStatus().then(setLibraryState, () => undefined);
      },
      onSettled: () => {
        vacuumAbort.current = null;
        setVacuuming(false);
        setOrganizeStatus(undefined);
      },
    });
  };

  // 数据整理：确认之后才跑（会停掉运行中的 agent）。成功提示带四项计数，失败按域码给原因。
  const runOrganize = (): void => {
    const controller = new AbortController();
    organizeAbort.current = controller;
    setOrganizing(true);
    const action = organize({
      signal: controller.signal,
      onStage: (status) => setOrganizeStatus(status),
    }).then((value) => {
      feedback.notify(
        t("organized", {
          stoppedAgents: value.stoppedAgents,
          orphanSessions: value.orphanSessions,
          orphanEvents: value.orphanEvents,
          rebuiltSessions: value.rebuiltSessions,
        }),
      );
      return value;
    });
    feedback.run(action, {
      onSuccess: () => {
        reloadRows();
        focusHeading();
      },
      onSettled: () => {
        organizeAbort.current = null;
        setOrganizing(false);
        setOrganizeStatus(undefined);
      },
    });
  };

  // 取消整理：中断面是动作自己（controller 在收口时清掉）。
  const cancelOrganize = (): void => {
    organizeAbort.current?.abort();
  };

  const pickFile = (): void => {
    fileRef.current?.click();
  };

  // 取消导入：中断面是动作自己（controller 在动作收口时清掉）。
  const cancelImport = (): void => {
    importAbort.current?.abort();
  };

  // 导入：阶段变化落到提示行；成功提示、重拉与在途标记由动作反馈统一收尾。
  const importFile = (file: File): void => {
    const controller = new AbortController();
    importAbort.current = controller;
    setImportStage("reading");
    feedback.run(
      importZip(file, {
        onStage: (stage) => {
          setImportStage(stage);
        },
        signal: controller.signal,
      }),
      {
        success: t("imported"),
        onSettled: () => {
          importAbort.current = null;
          setImportStage(null);
        },
        onSuccess: () => {
          reloadRows();
          focusHeading();
        },
      },
    );
  };

  // 批量导入：多个 zip 一次交给宿主（`POST /session-imports/batch`），逐条结果聚合成一条提示；
  // 失败的条目按**选中的文件名**给原因（宿主只回 package 里的 artifact 名，认不回用户选的是哪一个）。
  const importFiles = (files: readonly File[]): void => {
    const controller = new AbortController();
    importAbort.current = controller;
    setImportStage("reading");
    const action = importMany(files, { signal: controller.signal }).then((value) => {
      const failed = value.items.flatMap((item, index) =>
        item.ok
          ? []
          : [
              {
                name: files[index]?.name ?? t("importMany.package", { n: index + 1 }),
                reason: failureText(new ConversationManagerRequestError("", item.code), copy),
              },
            ],
      );
      const details = failed
        .map((item) => t("bulk.failed", { title: item.name, reason: item.reason }))
        .join("；");
      feedback.notify(
        t("importMany.done", {
          imported: value.items.length - failed.length,
          failed: failed.length,
        }) + (details === "" ? "" : " " + details),
      );
      return value;
    });
    feedback.run(action, {
      onSettled: () => {
        importAbort.current = null;
        setImportStage(null);
      },
      onSuccess: () => {
        reloadRows();
        focusHeading();
      },
    });
  };

  if (!rowsQuery.ready) {
    return rowsQuery.failure === null ? (
      <PageStatus t={t} status="loading" text={t("loading")} spinner />
    ) : (
      <PageStatus t={t} status="failure" text={rowsQuery.failure} onRetry={reloadRows} />
    );
  }

  const rows = rowsQuery.rows;
  const currentPage = rowsQuery.currentPage;
  const pageCount = rowsQuery.pageCount;
  const someSelected = rows.some((row) => selected.has(row.id));
  const allSelected = rows.length > 0 && someSelected && rows.every((row) => selected.has(row.id));
  const toggleSelectAll = (): void => {
    pick((previous) => {
      const next = new Set(previous);
      if (allSelected) {
        for (const row of rows) next.delete(row.id);
      } else {
        for (const row of rows) next.add(row.id);
      }
      return next;
    });
  };
  const viewTabs: readonly TabsOption<PageView>[] = [
    { value: "sessions", label: t("view.sessions") },
    { value: "usage", label: t("view.usage") },
  ];
  const bulkItems: readonly ToolbarItem[] = [
    {
      kind: "button",
      value: "archive",
      label: t("bulk.archiveNamed", { count: selected.size }),
      disabled: feedback.busy,
    },
    {
      kind: "button",
      value: "remove",
      label: t("bulk.removeNamed", { count: selected.size }),
      disabled: feedback.busy,
    },
    { kind: "separator", value: "separator" },
    { kind: "button", value: "clear", label: t("bulk.clear") },
  ];
  const onBulkAction = (value: string): void => {
    if (value === "archive") {
      setBulkArchiving(true);
      return;
    }
    if (value === "remove") {
      setBulkConfirming(true);
      return;
    }
    if (value === "clear") clearSelection();
  };

  return (
    <PageLayout
      data-view={view}
      width="full"
      scroll="none"
      aria-label={t("title")}
      title={t("title")}
      titleRef={headingRef}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            data-action="import"
            disabled={importStage !== null}
            aria-busy={importStage !== null}
            aria-label={importStage === null ? t("import") : t("importing")}
            onClick={pickFile}
          >
            {importStage === null ? t("import") : t("importing")}
          </Button>
          {importStage === null ? null : (
            <Button
              variant="outline"
              size="sm"
              data-action="import-cancel"
              aria-label={t("import.cancel")}
              onClick={cancelImport}
            >
              {t("import.cancel")}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            data-action="export-filtered"
            disabled={rows.length === 0 || feedback.busy}
            aria-label={t("exportFiltered")}
            onClick={runExportFiltered}
          >
            {t("exportFiltered")}
          </Button>
          {/* 数据整理：页面上唯一会**停掉运行中 agent** 的动作，所以先确认、再执行、可取消。 */}
          <Button
            variant="outline"
            size="sm"
            data-action="organize"
            disabled={organizing || feedback.busy}
            aria-busy={organizing}
            aria-label={organizing ? organizeStageText(t, organizeStatus) : t("organize")}
            onClick={() => {
              setOrganizeConfirming(true);
            }}
          >
            {organizing ? organizeStageText(t, organizeStatus) : t("organize")}
          </Button>
          {/* 压缩数据库：与整理并列的运维动作。只在服务端说「值得压缩」时可用，旁边显示可回收量。 */}
          <Button
            variant="outline"
            size="sm"
            data-action="vacuum"
            disabled={!ops.compress.enabled || vacuuming || feedback.busy}
            aria-busy={vacuuming}
            aria-label={
              ops.compress.enabled
                ? t("vacuum.reclaimable", { size: ops.compress.reclaimable })
                : t("vacuum")
            }
            onClick={() => {
              setVacuumConfirming(true);
            }}
          >
            {vacuuming
              ? organizeStageText(t, organizeStatus)
              : ops.compress.enabled
                ? t("vacuum.reclaimable", { size: ops.compress.reclaimable })
                : t("vacuum")}
          </Button>
          {vacuuming ? (
            <Button
              variant="outline"
              size="sm"
              data-action="vacuum-cancel"
              aria-label={t("vacuum.cancel")}
              onClick={() => {
                vacuumAbort.current?.abort();
              }}
            >
              {t("vacuum.cancel")}
            </Button>
          ) : null}
          {organizing ? (
            <Button
              variant="outline"
              size="sm"
              data-action="organize-cancel"
              aria-label={t("organize.cancel")}
              onClick={cancelOrganize}
            >
              {t("organize.cancel")}
            </Button>
          ) : null}
        </>
      }
    >
      <input
        ref={fileRef}
        type="file"
        accept=".zip,application/zip"
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = "";
          const file = files[0];
          if (file === undefined) return;
          // 多选 zip = 一次批量导入；单个文件走单条导入（阶段回调与提示不变）。
          if (files.length > 1) {
            importFiles(files);
            return;
          }
          importFile(file);
        }}
      />
      <Stack gap={12} className={pageBodyStyle} data-view-body="">
        <Tabs
          className={viewTabsStyle}
          label={t("view.label")}
          value={view}
          tabs={viewTabs}
          onChange={selectView}
        />
        {view === "usage" ? (
          <UsageView
            report={usage}
            loading={usageLoading}
            error={usageError}
            tab={usageTab}
            onTab={setUsageTab}
            range={usageRange}
            onRange={requestUsage}
            onRetry={() => {
              requestUsage(usageRange);
            }}
            onlySubagents={usageOnlySubagents}
            onOnlySubagents={setUsageOnlySubagents}
            t={t}
          />
        ) : (
          <Stack
            gap={12}
            className={pageBodyStyle}
            data-list=""
            data-search-stage={rowsQuery.searchStage}
            aria-busy={rowsQuery.loading ? "true" : undefined}
          >
            {ops.banner.visible ? (
              // 只说「有历史会话还没建索引」这一件事，并给一条直达动作（不解释后续）。
              <Row gap={12} align="center" className={bannerStyle} data-role="migration-banner">
                <Text size="sm">{t("banner.unmigrated", { sessions: ops.banner.sessions })}</Text>
                <Button
                  variant="outline"
                  size="sm"
                  data-action="banner-organize"
                  disabled={organizing || feedback.busy}
                  onClick={() => {
                    setOrganizeConfirming(true);
                  }}
                >
                  {t("banner.goOrganize")}
                </Button>
              </Row>
            ) : null}
            <Row
              wrap
              gap={12}
              align="center"
              fixed
              role="group"
              aria-label={t("filter.label")}
              data-role="filters"
            >
              <Row grow gap={8} align="center">
                <Input
                  className={searchInputStyle}
                  data-filter="search"
                  type="search"
                  icon={<Search size={16} strokeWidth={1.5} aria-hidden="true" />}
                  value={rowsQuery.query}
                  placeholder={t("search")}
                  aria-label={t("search")}
                  onChange={(event) => {
                    rowsQuery.setQuery(event.currentTarget.value);
                  }}
                />
                {rowsQuery.query === "" ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("clearSearch")}
                    onClick={rowsQuery.clearQuery}
                    icon={<X size={14} strokeWidth={1.5} aria-hidden="true" />}
                  />
                )}
              </Row>
              <Row gap={8} align="center" fixed data-filter="time">
                <Text size="sm" tone="tertiary">
                  {t("filter.time")}
                </Text>
                <Select
                  label={t("filter.time")}
                  value={rowsQuery.timeFilter}
                  options={timeOptions(t)}
                  onChange={(next) => {
                    if (isTimeFilter(next) && next !== rowsQuery.timeFilter) {
                      rowsQuery.setTimeFilter(next);
                    }
                  }}
                />
              </Row>
              <Row gap={8} align="center" fixed data-filter="archived">
                <Text size="sm" tone="tertiary">
                  {t("filter.archived")}
                </Text>
                <Select
                  label={t("filter.archived")}
                  value={rowsQuery.archivedFilter}
                  options={archivedOptions(t)}
                  onChange={(next) => {
                    if (isArchivedFilter(next) && next !== rowsQuery.archivedFilter) {
                      rowsQuery.setArchivedFilter(next);
                    }
                  }}
                />
              </Row>
              <Row gap={8} align="center" fixed data-filter="subagents">
                <Checkbox
                  label={t("showSubagents")}
                  checked={rowsQuery.showSubagents}
                  onChange={rowsQuery.toggleSubagents}
                />
              </Row>
            </Row>
            {importStage === null ? null : (
              <Feedback
                tone="notice"
                source="import"
                busy
                text={t(importStage === "reading" ? "import.reading" : "import.committing")}
              />
            )}
            {feedback.failure === null ? null : (
              <Feedback tone="failure" source="result" text={feedback.failure} />
            )}
            {rowsQuery.failure === null ? null : (
              <Feedback
                tone="failure"
                source="reload"
                text={rowsQuery.failure}
                retry={{ label: t("retry"), onRetry: reloadRows }}
              />
            )}
            <VisuallyHidden>
              <span role="status" data-announce="rows">
                {rowsQuery.announcement ?? ""}
              </span>
            </VisuallyHidden>
            {rows.length === 0 ? null : (
              <Row
                gap={12}
                align="center"
                justify="between"
                wrap
                fixed
                data-role="bulk-bar"
                data-bulk={selected.size === 0 ? "idle" : "active"}
              >
                <Checkbox
                  label={t("selectAll")}
                  checked={allSelected}
                  indeterminate={someSelected && !allSelected}
                  onChange={toggleSelectAll}
                />
                {selected.size === 0 ? null : (
                  <Row gap={12} align="center" wrap fixed>
                    <Text size="sm" tone="tertiary">
                      {t("bulk.selected", { count: selected.size })}
                    </Text>
                    <Toolbar label={t("bulk.toolbar")} items={bulkItems} onAction={onBulkAction} />
                  </Row>
                )}
              </Row>
            )}
            <Stack gap={12} className={listScrollStyle} data-role="list-scroll">
              {rows.length === 0 ? (
                <div
                  className={listStatusStyle}
                  data-status={rowsQuery.settledQuery === "" ? "empty" : "empty-search"}
                >
                  <EmptyState
                    title={rowsQuery.settledQuery === "" ? t("empty") : t("emptySearch")}
                    {...(rowsQuery.settledQuery === ""
                      ? {
                          action: (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={importStage !== null}
                              onClick={pickFile}
                            >
                              {t("import")}
                            </Button>
                          ),
                        }
                      : {})}
                  />
                </div>
              ) : (
                <ListGroup data-role="session-list">
                  {rows.map((row) => (
                    <div
                      key={row.id}
                      className={rowItemStyle}
                      data-session-id={row.id}
                      data-archived={row.archived ? "true" : "false"}
                      data-subagent={row.subagent ? "true" : "false"}
                    >
                      <ListRow
                        className={rowStyle}
                        itemId={row.id}
                        leading={
                          <Checkbox
                            hideLabel
                            label={t("selectNamed", { title: row.title })}
                            checked={selected.has(row.id)}
                            onChange={() => {
                              toggleSelect(row.id);
                            }}
                          />
                        }
                        title={
                          <Row as="span" gap={8} align="center" grow>
                            <Text size="md" truncate>
                              {row.title}
                            </Text>
                            {row.archived ? <Tag tone="neutral">{t("archived")}</Tag> : null}
                            {row.subagent ? <Tag tone="quiet">{t("subagent")}</Tag> : null}
                          </Row>
                        }
                        summary={[row.workspace, timeLabel(row.updatedAt, now, t)].join(" · ")}
                        meta={
                          <Row gap={8} align="center" fixed>
                            {row.archived ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                data-action="unarchive"
                                disabled={feedback.busy}
                                aria-label={t("unarchiveNamed", { title: row.title })}
                                onClick={() => {
                                  runRowAction(unarchive(row.id));
                                }}
                              >
                                {t("unarchive")}
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                data-action="archive"
                                disabled={feedback.busy}
                                aria-label={t("archiveNamed", { title: row.title })}
                                onClick={() => {
                                  runRowAction(archive(row.id));
                                }}
                              >
                                {t("archive")}
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              data-action="export"
                              disabled={feedback.busy}
                              aria-label={t("exportNamed", { title: row.title })}
                              onClick={() => {
                                runRowAction(exportZip(row.id));
                              }}
                            >
                              {t("export")}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              data-action="remove"
                              disabled={feedback.busy}
                              aria-disabled={row.archived ? undefined : "true"}
                              aria-label={t("removeNamed", { title: row.title })}
                              onClick={() => {
                                // 未归档的会话不能删除：按钮可聚焦，点了给理由，不用无理由的原生 disabled。
                                if (!row.archived) {
                                  feedback.reject(t("failure.notArchived"));
                                  return;
                                }
                                setConfirming(row);
                              }}
                            >
                              {t("remove")}
                            </Button>
                          </Row>
                        }
                      />
                    </div>
                  ))}
                </ListGroup>
              )}
            </Stack>
            {rows.length === 0 ? null : (
              <Row
                gap={12}
                align="center"
                justify="end"
                fixed
                data-pagination=""
                data-page-current={currentPage}
                data-page-total={pageCount}
              >
                <Text size="sm" tone="tertiary" tabular>
                  {t("page.label", { page: currentPage, total: pageCount })}
                </Text>
                <Pagination
                  page={currentPage}
                  pageCount={pageCount}
                  onChange={rowsQuery.goToPage}
                  label={t("page.nav")}
                  previousLabel={t("page.previous")}
                  nextLabel={t("page.next")}
                />
              </Row>
            )}
          </Stack>
        )}
      </Stack>
      {feedback.notice === null || toastSeen === feedback.seq ? null : (
        <Toast
          key={feedback.seq}
          text={feedback.notice}
          tone="success"
          holdMs={Math.min(8_000, Math.max(3_000, feedback.notice.length * 80))}
          onDone={() => {
            setToastSeen(feedback.seq);
          }}
        />
      )}
      <Modal
        open={confirming !== null}
        onClose={() => {
          setConfirming(null);
        }}
        title={t("confirmTitle")}
        closeLabel={t("close")}
        tone="warning"
        description={t("confirmDescription")}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={feedback.busy}
              onClick={() => {
                setConfirming(null);
              }}
            >
              {t("confirmCancel")}
            </Button>
            <Button
              variant="primary"
              tone="danger"
              data-tone="danger"
              disabled={feedback.busy}
              aria-busy={feedback.busy}
              onClick={() => {
                const target = confirming;
                if (target === null) return;
                feedback.run(remove(target.id), {
                  success: t("removed"),
                  onSettled: () => {
                    setConfirming(null);
                  },
                  onSuccess: () => {
                    reloadRows();
                    focusHeading();
                  },
                });
              }}
            >
              {t("confirmAccept")}
            </Button>
          </>
        }
      />
      <Modal
        open={bulkArchiving}
        onClose={() => {
          setBulkArchiving(false);
        }}
        title={t("bulkArchive.confirmTitle")}
        closeLabel={t("close")}
        description={t("bulkArchive.confirmDescription")}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={feedback.busy}
              onClick={() => {
                setBulkArchiving(false);
              }}
            >
              {t("confirmCancel")}
            </Button>
            <Button
              variant="primary"
              data-action="bulk-archive-confirm"
              disabled={feedback.busy}
              aria-busy={feedback.busy}
              onClick={() => {
                runBulkArchive([...selected]);
              }}
            >
              {t("bulkArchive.confirmAccept")}
            </Button>
          </>
        }
      />
      <Modal
        open={vacuumConfirming}
        onClose={() => {
          setVacuumConfirming(false);
        }}
        title={t("vacuum.confirmTitle")}
        closeLabel={t("close")}
        tone="warning"
        description={t("vacuum.confirmDescription")}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={feedback.busy}
              onClick={() => {
                setVacuumConfirming(false);
              }}
            >
              {t("confirmCancel")}
            </Button>
            <Button
              disabled={feedback.busy}
              aria-busy={feedback.busy}
              onClick={() => {
                setVacuumConfirming(false);
                runVacuum();
              }}
            >
              {t("vacuum.confirmAccept")}
            </Button>
          </>
        }
      />
      <Modal
        open={organizeConfirming}
        onClose={() => {
          setOrganizeConfirming(false);
        }}
        title={t("organize.confirmTitle")}
        closeLabel={t("close")}
        tone="warning"
        description={t("organize.confirmDescription")}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={feedback.busy}
              onClick={() => {
                setOrganizeConfirming(false);
              }}
            >
              {t("confirmCancel")}
            </Button>
            <Button
              variant="primary"
              data-action="organize-confirm"
              disabled={feedback.busy}
              aria-busy={feedback.busy}
              onClick={() => {
                setOrganizeConfirming(false);
                runOrganize();
              }}
            >
              {t("organize.confirmAccept")}
            </Button>
          </>
        }
      />
      <Modal
        open={bulkConfirming}
        onClose={() => {
          setBulkConfirming(false);
        }}
        title={t("bulk.confirmTitle")}
        closeLabel={t("close")}
        tone="warning"
        description={t("bulk.confirmDescription")}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={feedback.busy}
              onClick={() => {
                setBulkConfirming(false);
              }}
            >
              {t("confirmCancel")}
            </Button>
            <Button
              variant="primary"
              tone="danger"
              data-tone="danger"
              disabled={feedback.busy}
              aria-busy={feedback.busy}
              onClick={() => {
                runBulkDelete([...selected]);
              }}
            >
              {t("bulk.confirmAccept")}
            </Button>
          </>
        }
      />
    </PageLayout>
  );
}
