// 整理作业的阶段文案：阶段码 → 字典键 → 文案。
//
// 为什么单独一个模块：页面只用它渲染按钮文案，而这条映射要能被**纯函数**用例钉住
//（页面模块带 React 与 css module，node 侧跑不起来）。
import type { OrganizeStatus } from "../shape.ts";
import type { ConversationManagerTranslate } from "./locales.ts";

// 阶段码 → 文案：宿主只发表（`queued | migrations | orphans | stats | vacuum | done | failed`），
// 这里逐个对到字典键上（不拼字符串：拼错了类型不报、页面就会露键名）。
function stageLabelOf(t: ConversationManagerTranslate, stage: string): string {
  switch (stage) {
    case "migrations":
      return t("organize.stage.migrations");
    case "sessions":
      return t("organize.stage.sessions");
    case "materialize":
      return t("organize.stage.materialize");
    case "prune":
      return t("organize.stage.prune");
    case "events":
      return t("organize.stage.events");
    case "attachments":
      return t("organize.stage.attachments");
    case "stats":
      return t("organize.stage.stats");
    case "vacuum":
      return t("organize.stage.vacuum");
    case "done":
      return t("organize.stage.done");
    case "failed":
      return t("organize.stage.failed");
    default:
      return t("organize.stage.queued");
  }
}

/**
 * 整理中的按钮文案：有阶段就写「正在整理：X · 已用 Ns」，没有就退回「整理中…」。
 * @param t - 页面拿到的翻译座。
 * @param status - 宿主回报的阶段（还没回报时 undefined）。
 * @returns 按钮与 aria-label 共用的那句话。
 */
export function organizeStageText(
  t: ConversationManagerTranslate,
  status: OrganizeStatus | undefined,
): string {
  if (status === undefined) return t("organizing");
  const seconds = Math.max(0, Math.round(status.elapsedMs / 1000));
  const stage = stageLabelOf(t, status.stage);
  // 有阶段内进度就带上「12/33」：整理可能跑几分钟，只有阶段名分不清「在动」还是「卡住」。
  const progress = status.progress;
  if (progress === undefined) return t("organize.progress", { stage, seconds });
  return t("organize.progressWithCount", {
    stage,
    done: progress.done,
    total: progress.total,
    seconds,
  });
}
