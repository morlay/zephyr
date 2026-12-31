// 视图 tab 的文案（`conversation.view` 的条目）：本仓自造的字典，只给本仓会话头渲染的那几格 tab 用。
//
// 为什么不是改上游 `chat` 字典的 `view.chat`：上游 `LocaleRuntime.register` 对同一 namespace 已注册过的 locale 抛错
// （`locale namespace "chat" already has locale "zh"`），而本包的 `chat` 字典是生成物空壳（数据由上游行自己注册）——
// 上游那份 zh 覆盖不了。本仓的会话头座位是渲染视图 tab 的那一格（`conversation-session-header.seat.tsx`），
// 所以文案的 owner 落在这里：按视图 id 取本字典，没覆盖的 id（上游后加的视图）回退条目自带的 label。
//
// 除中文外的语言照抄上游 `ui-chat` 的 `view.chat`（改名只改中文）；字典**数据**由 `ViewTabLocales` 经
// `LocaleRegistrar` 注册，座位用 `seatLocale()` 拿 `t`。
import { LocaleDictionary, LocaleNamespace } from "@morlay/zephyr-ui/contract";

/** `conversationViewTab` 字典的键域（本仓覆盖的视图 tab 名）。 */
export type ViewTabKey = "view.chat";

/** `conversationViewTab` 字典类（命名空间 `conversationViewTab`）。 */
@LocaleNamespace({ ns: "conversationViewTab" })
export class ViewTabDictionary extends LocaleDictionary<ViewTabKey> {}

/** 中文文案。 */
const zh: Record<ViewTabKey, string> = {
  "view.chat": "会话",
};

/** 英文文案。 */
const en: Record<ViewTabKey, string> = {
  "view.chat": "Chat",
};

/** 日文文案。 */
const ja: Record<ViewTabKey, string> = {
  "view.chat": "チャット",
};

/** 西班牙文文案。 */
const es: Record<ViewTabKey, string> = {
  "view.chat": "Chat",
};

/** 法文文案。 */
const fr: Record<ViewTabKey, string> = {
  "view.chat": "Discussion",
};

/** 德文文案。 */
const de: Record<ViewTabKey, string> = {
  "view.chat": "Chat",
};

/** 俄文文案。 */
const ru: Record<ViewTabKey, string> = {
  "view.chat": "Чат",
};

/** 葡萄牙文文案。 */
const pt: Record<ViewTabKey, string> = {
  "view.chat": "Chat",
};

/** 八语言字典（`LocaleRegistrar.register` 收的就是这一份）。 */
export const VIEW_TAB_LOCALES = { zh, en, ja, es, fr, de, ru, pt };
