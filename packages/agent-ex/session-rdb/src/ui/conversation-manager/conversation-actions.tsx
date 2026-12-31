// 页头动作区（`PageLayout` 的 `actions`）：日常管理动作（导入 / 导出筛选结果）与运维动作（数据整理 / 压缩数据库）。
//
// 行为与主次不在这里发明：导入与导出是常驻入口，整理 / 压缩走确认弹窗（弹窗状态在页面）；
// 在途时旁边的「取消」与按钮文案按阶段画（阶段由宿主回报，文案由 `organizeStageText` 翻）。
import { Button } from "@morlay/zephyr-ui";
import type { ReactNode } from "react";
import type { OrganizeStatus } from "../shape.ts";
import type { ConversationImportStage } from "./conversation-manager.controller.ts";
import type { ConversationManagerTranslate } from "./locales.ts";
import type { OpsActions } from "./ops-actions.ts";
import { organizeStageText } from "./organize-stage.ts";

/** 页头动作区的 props。 */
export interface ConversationActionsProps {
  t: ConversationManagerTranslate;
  /** 有动作在途（成功 / 失败反馈同一套）：在途时动作按钮一律禁用。 */
  busy: boolean;
  /** 导入的阶段（null = 没有在途导入）。 */
  importStage: ConversationImportStage | null;
  /** 打开文件选择（导入入口）。 */
  onPickFile: () => void;
  /** 取消在途导入。 */
  onCancelImport: () => void;
  /** 现在有没有行（没有行时「导出筛选结果」不可用）。 */
  hasRows: boolean;
  /** 导出当前筛选结果。 */
  onExportFiltered: () => void;
  /** 数据整理在途与阶段（长任务：阶段由宿主回报）。 */
  organizing: boolean;
  organizeStatus: OrganizeStatus | undefined;
  /** 请求整理（页面开确认弹窗）。 */
  onOrganize: () => void;
  /** 取消在途整理。 */
  onCancelOrganize: () => void;
  /** 压缩数据库：可不可用与可回收量由服务端给。 */
  compress: OpsActions["compress"];
  vacuuming: boolean;
  /** 请求压缩（页面开确认弹窗）。 */
  onVacuum: () => void;
  /** 取消在途压缩。 */
  onCancelVacuum: () => void;
}

/**
 * 画页头动作区：导入 / 取消导入、导出筛选结果、数据整理、压缩数据库（含各自的取消）。
 * @param props - 字典、在途与阶段、运维判据与各自的回调。
 * @returns 动作按钮（由 `PageLayout` 的 `actions` 那一格装着）。
 */
export function ConversationActions({
  t,
  busy,
  importStage,
  onPickFile,
  onCancelImport,
  hasRows,
  onExportFiltered,
  organizing,
  organizeStatus,
  onOrganize,
  onCancelOrganize,
  compress,
  vacuuming,
  onVacuum,
  onCancelVacuum,
}: ConversationActionsProps): ReactNode {
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        data-action="import"
        disabled={importStage !== null}
        aria-busy={importStage !== null}
        aria-label={importStage === null ? t("import") : t("importing")}
        onClick={onPickFile}
      >
        {importStage === null ? t("import") : t("importing")}
      </Button>
      {importStage === null ? null : (
        <Button
          variant="outline"
          size="sm"
          data-action="import-cancel"
          aria-label={t("import.cancel")}
          onClick={onCancelImport}
        >
          {t("import.cancel")}
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        data-action="export-filtered"
        disabled={!hasRows || busy}
        aria-label={t("exportFiltered")}
        onClick={onExportFiltered}
      >
        {t("exportFiltered")}
      </Button>
      {/* 数据整理：页面上唯一会**停掉运行中 agent** 的动作，所以先确认、再执行、可取消。 */}
      <Button
        variant="outline"
        size="sm"
        data-action="organize"
        disabled={organizing || busy}
        aria-busy={organizing}
        aria-label={organizing ? organizeStageText(t, organizeStatus) : t("organize")}
        onClick={onOrganize}
      >
        {organizing ? organizeStageText(t, organizeStatus) : t("organize")}
      </Button>
      {/* 压缩数据库：与整理并列的运维动作。只在服务端说「值得压缩」时可用，旁边显示可回收量。 */}
      <Button
        variant="outline"
        size="sm"
        data-action="vacuum"
        disabled={!compress.enabled || vacuuming || busy}
        aria-busy={vacuuming}
        aria-label={
          compress.enabled ? t("vacuum.reclaimable", { size: compress.reclaimable }) : t("vacuum")
        }
        onClick={onVacuum}
      >
        {vacuuming
          ? organizeStageText(t, organizeStatus)
          : compress.enabled
            ? t("vacuum.reclaimable", { size: compress.reclaimable })
            : t("vacuum")}
      </Button>
      {vacuuming ? (
        <Button
          variant="outline"
          size="sm"
          data-action="vacuum-cancel"
          aria-label={t("vacuum.cancel")}
          onClick={onCancelVacuum}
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
          onClick={onCancelOrganize}
        >
          {t("organize.cancel")}
        </Button>
      ) : null}
    </>
  );
}
