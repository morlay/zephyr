// 子代理的字典（`subagent` 命名空间，8 语言）：键域只留本仓还在用的文案。
//
// 只读 composer 的四条照上游 `ui-subagent` 的口径；`section.title` 是会话面板里子智能体那一节的标题
// （`SubagentActivities` 的活动标题，措辞与上游同键一致）。相对时间不在这里：面板按 `time` 数字自己算，
// 文案取面板自己的 `sessionPanel` 字典。
//
// 字典**数据**由 `SubagentSlots` 经 `LocaleRegistrar` 注册；行与座位用 `LocaleRegistrar.bind(SubagentDictionary)` /
// `seatLocale()` 拿 `t`。
import { LocaleDictionary, LocaleNamespace } from "@morlay/zephyr-ui/contract";

/** `subagent` 字典的键域（只读提示与面板分节标题）。 */
export type SubagentKey =
  | "readonly.title"
  | "readonly.oneShot.title"
  | "readonly.oneShot.body"
  | "readonly.unknown.body"
  | "section.title";

/** `subagent` 字典类（命名空间 `subagent`）。 */
@LocaleNamespace({ ns: "subagent" })
export class SubagentDictionary extends LocaleDictionary<SubagentKey> {}

/** 中文文案。 */
const zh: Record<SubagentKey, string> = {
  "readonly.title": "此子智能体暂时只读",
  "readonly.oneShot.title": "一次性子智能体记录",
  "readonly.oneShot.body": "一次性任务不支持后续消息，可在这里查看完整执行记录。",
  "readonly.unknown.body": "读取子会话后才能确定是否可继续。",
  "section.title": "子智能体",
};

/** 英文文案。 */
const en: Record<SubagentKey, string> = {
  "readonly.title": "This subagent is read-only for now",
  "readonly.oneShot.title": "One-shot subagent record",
  "readonly.oneShot.body":
    "One-shot tasks do not accept follow-ups; review the full execution record here.",
  "readonly.unknown.body": "Read the child session to determine whether it can be continued.",
  "section.title": "Subagents",
};

/** 日文文案。 */
const ja: Record<SubagentKey, string> = {
  "readonly.title": "このサブエージェントは現在読み取り専用です",
  "readonly.oneShot.title": "単発サブエージェントの記録",
  "readonly.oneShot.body":
    "単発タスクは追加のメッセージを受け付けません。ここで実行記録の全体を確認できます。",
  "readonly.unknown.body": "子セッションを確認して、継続できるかどうかを判断してください。",
  "section.title": "サブエージェント",
};

/** 西班牙文文案。 */
const es: Record<SubagentKey, string> = {
  "readonly.title": "Este subagente es de solo lectura por ahora",
  "readonly.oneShot.title": "Registro de subagente de una sola vez",
  "readonly.oneShot.body":
    "Las tareas únicas no aceptan seguimientos; revise el registro de ejecución completo aquí.",
  "readonly.unknown.body": "Lea la sesión secundaria para determinar si se puede continuar.",
  "section.title": "Subagentes",
};

/** 法文文案。 */
const fr: Record<SubagentKey, string> = {
  "readonly.title": "Ce sous-agent est actuellement en lecture seule",
  "readonly.oneShot.title": "Enregistrement de sous-agent unique",
  "readonly.oneShot.body":
    "Les tâches ponctuelles n’acceptent pas de messages de suivi ; consultez leur journal d’exécution complet ici.",
  "readonly.unknown.body": "Lisez la séance enfant pour déterminer si elle peut être poursuivie.",
  "section.title": "Sous-agents",
};

/** 德文文案。 */
const de: Record<SubagentKey, string> = {
  "readonly.title": "Dieser Subagent ist derzeit schreibgeschützt",
  "readonly.oneShot.title": "Einmaliger Subagentendatensatz",
  "readonly.oneShot.body":
    "Einmalige Aufgaben akzeptieren keine Folgeaufgaben; Sehen Sie sich hier den vollständigen Ausführungsbericht an.",
  "readonly.unknown.body":
    "Lesen Sie die untergeordnete Sitzung, um festzustellen, ob sie fortgesetzt werden kann.",
  "section.title": "Subagenten",
};

/** 俄文文案。 */
const ru: Record<SubagentKey, string> = {
  "readonly.title": "Этот субагент пока доступен только для чтения.",
  "readonly.oneShot.title": "Разовая запись субагента",
  "readonly.oneShot.body":
    "Одноразовые задачи не допускают последующих действий; просмотреть полную запись выполнения можно здесь.",
  "readonly.unknown.body": "Прочтите дочерний сеанс, чтобы определить, можно ли его продолжить.",
  "section.title": "Субагенты",
};

/** 葡萄牙文文案。 */
const pt: Record<SubagentKey, string> = {
  "readonly.title": "Este subagente é somente leitura por enquanto",
  "readonly.oneShot.title": "Registro de subagente único",
  "readonly.oneShot.body":
    "Tarefas únicas não aceitam acompanhamentos; revise o registro completo da execução aqui.",
  "readonly.unknown.body": "Leia a sessão secundária para determinar se ela pode continuar.",
  "section.title": "Subagentes",
};

/** 八语言字典（`LocaleRegistrar.register` 收的就是这一份）。 */
export const SUBAGENT_LOCALES = { zh, en, ja, es, fr, de, ru, pt };
