// 消息动作行的文案字典：编辑（撤回回填）与重试两个动作，以及它们的确认框。
//
// 分叉不在这个字典里：它的入口在回合末尾（上游 `TurnTailNodeView` 的 `onBranch`），文案归上游 `chat` 命名空间。
//
// 与「对话管理」页面的字典分开：那个是页面文案，这些是聊天消息行上的动作文案，读者与生命周期都不同。
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";

import { Locale } from "@morlay/zephyr-ui/contract";

// 本包消息动作字典的 namespace。
export const NS = "sessionEditor";

// 简体中文是 key 真源。
export const zh = {
  edit: "编辑",
  "edit.title": "编辑消息",
  "edit.description": "将撤回该消息及其之后的对话内容到输入框，请修改后重新发送。",
  "edit.confirm": "撤回并编辑",
  "edit.attachmentsNotRefilled":
    "已撤回；{count} 个附件没能放回输入框（文件类附件需要重新附加，库里的副本保留）。",
  retry: "重试此回合",
  "retry.title": "重试回合",
  "retry.description": "将重新生成第 {turn} 轮的回复，并抛弃该回合之后的内容。",
  "retry.confirm": "确认重试",
  cancel: "取消",
  "action.failed": "操作失败：会话编辑没有生效，请重试。",
  "action.failedWith": "操作失败：会话编辑没有生效 —— {reason}",
  // 派生已经成功、只是源会话没归档：不能报成「整个失败」，否则用户会重做一遍、派生出孤儿会话。
  "action.parentArchiveFailed": "新会话已经派生好了，但旧会话没能归档：列表里它还在。",
} satisfies Record<string, string>;

// 消息动作字典的 key 集合。
export type SessionEditorKey = keyof typeof zh;

// 英文对照表。
export const en = {
  edit: "Edit",
  "edit.title": "Edit message",
  "edit.description":
    "The message and everything after it are withdrawn into the composer; edit and send again.",
  "edit.confirm": "Withdraw and edit",
  "edit.attachmentsNotRefilled":
    "Withdrawn; {count} attachment(s) could not be put back into the composer (file attachments must be re-attached; the stored copies are kept).",
  retry: "Retry this turn",
  "retry.title": "Retry turn",
  "retry.description":
    "Regenerates the reply of turn {turn} and discards everything after that turn.",
  "retry.confirm": "Retry",
  cancel: "Cancel",
  "action.failed": "The edit was not applied. Please try again.",
  "action.failedWith": "The edit was not applied: {reason}",
  "action.parentArchiveFailed":
    "The new session was forked, but the old one could not be archived; it is still listed.",
} satisfies Record<SessionEditorKey, string>;

/** 本包字典绑定后的翻译座：键集合就是字典的键集合。 */
export type SessionEditorTranslate = (
  key: SessionEditorKey,
  params?: Record<string, unknown>,
) => string;

// `Locale.register` 的返回值**必须**是上游那个 disposer（`:390-441`）：行卸载时上游注册表里不许留这一份。
// `bind(ns)` 给的是 `(key: string) => string`，对得上本包的 `SessionEditorTranslate`（键更窄即可，参数少一个即可）。
/**
 * 本包消息动作字典的**唯一注册处**：上游 `locale.register` 对同一 namespace + locale 二次注册会抛，
 * 所以消息行只经这里 `bind`。
 */
@Injectable()
export class SessionEditorLocales implements OnInit {
  private readonly locale = inject(Locale);

  onInit(ctx: Context): void {
    ctx.effect(() => this.locale.register(NS, "zh", zh), "sessionEditor: locale zh");
    ctx.effect(() => this.locale.register(NS, "en", en), "sessionEditor: locale en");
  }

  /** 本包字典绑定后的翻译座。 */
  t(): SessionEditorTranslate {
    return this.locale.bind(NS);
  }
}
