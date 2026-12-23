// 旁支会话的字典（`sidechat` 命名空间，8 语言）：键域只留本仓还在用的文案。
//
// 上游那份字典的菜单、改名、归档弹窗与分节那几批键随三条右键菜单、活动分节与弹窗一起去掉（本仓不装它们）。
// 字典**数据**由 `SidechatSlots` 经 `LocaleRegistrar` 注册；字典**令牌**（`inject(SidechatDictionary)` 得 `.t`）由
// `provideSidechatUi()` 的清单给——座位组件与旁支行都读令牌，不靠同一清单里兄弟行顺手把数据注册进 locale 服务。
import { LocaleDictionary, LocaleNamespace } from "@morlay/zephyr-ui/contract";

/** `sidechat` 字典的键域（旁支行与三个组件用到的文案）。 */
export type SidechatKey =
  | "command"
  | "command.description"
  | "shortcut.noSession"
  | "title"
  | "createFailed"
  | "insertUnavailable"
  | "action.insertToMain"
  | "action.insertedToMain"
  | "archive.undo";

/** `sidechat` 字典类（命名空间 `sidechat`）。 */
@LocaleNamespace({ ns: "sidechat" })
export class SidechatDictionary extends LocaleDictionary<SidechatKey> {}

/** 中文文案。 */
const zh: Record<SidechatKey, string> = {
  command: "侧边对话",
  "command.description": "从当前位置分支，在右侧栏继续",
  "shortcut.noSession": "请先打开一个会话",
  title: "侧边对话",
  createFailed: "无法创建侧边对话，请稍后再试",
  insertUnavailable: "主对话输入框当前不可编辑",
  "action.insertToMain": "引用到主对话",
  "action.insertedToMain": "已引用到主对话",
  "archive.undo": "撤销",
};

/** 英文文案。 */
const en: Record<SidechatKey, string> = {
  command: "Side conversation",
  "command.description": "Branch from the current point and continue in the right sidebar",
  "shortcut.noSession": "Open a session first",
  title: "Side conversation",
  createFailed: "Could not create the side conversation. Try again later.",
  insertUnavailable: "The main conversation composer cannot be edited right now",
  "action.insertToMain": "Add to main conversation",
  "action.insertedToMain": "Added to main conversation",
  "archive.undo": "Undo",
};

/** 日文文案。 */
const ja: Record<SidechatKey, string> = {
  command: "サイド会話",
  "command.description": "現在の位置から分岐し、右サイドバーで続ける",
  "shortcut.noSession": "先にセッションを開いてください",
  title: "サイド会話",
  createFailed: "サイド会話を作成できませんでした。後でもう一度お試しください。",
  insertUnavailable: "メイン会話の入力欄は現在編集できません",
  "action.insertToMain": "メイン会話に引用",
  "action.insertedToMain": "メイン会話に引用しました",
  "archive.undo": "元に戻す",
};

/** 西班牙文文案。 */
const es: Record<SidechatKey, string> = {
  command: "Conversación lateral",
  "command.description":
    "Crear una rama desde el punto actual y continuar en la barra lateral derecha",
  "shortcut.noSession": "Primero abra una sesión",
  title: "Conversación lateral",
  createFailed: "No se pudo crear la conversación lateral. Inténtalo de nuevo más tarde.",
  insertUnavailable: "El cuadro de entrada de la conversación principal no se puede editar ahora",
  "action.insertToMain": "Añadir a la conversación principal",
  "action.insertedToMain": "Añadido a la conversación principal",
  "archive.undo": "Deshacer",
};

/** 法文文案。 */
const fr: Record<SidechatKey, string> = {
  command: "Conversation latérale",
  "command.description":
    "Créer une branche depuis le point actuel et continuer dans la barre latérale droite",
  "shortcut.noSession": "Ouvrir d'abord une session",
  title: "Conversation latérale",
  createFailed: "Impossible de créer la conversation latérale. Réessayez plus tard.",
  insertUnavailable:
    "Le champ de saisie de la conversation principale n'est pas modifiable pour le moment",
  "action.insertToMain": "Ajouter à la conversation principale",
  "action.insertedToMain": "Ajouté à la conversation principale",
  "archive.undo": "Annuler",
};

/** 德文文案。 */
const de: Record<SidechatKey, string> = {
  command: "Seitengespräch",
  "command.description":
    "Vom aktuellen Punkt verzweigen und in der rechten Seitenleiste fortsetzen",
  "shortcut.noSession": "Öffnen Sie zunächst eine Sitzung",
  title: "Seitengespräch",
  createFailed: "Das Seitengespräch konnte nicht erstellt werden. Versuche es später erneut.",
  insertUnavailable: "Das Eingabefeld des Hauptgesprächs kann derzeit nicht bearbeitet werden",
  "action.insertToMain": "Zum Hauptgespräch hinzufügen",
  "action.insertedToMain": "Zum Hauptgespräch hinzugefügt",
  "archive.undo": "Rückgängig",
};

/** 俄文文案。 */
const ru: Record<SidechatKey, string> = {
  command: "Боковой разговор",
  "command.description": "Создать ветку от текущей точки и продолжить в правой боковой панели",
  "shortcut.noSession": "Сначала откройте сеанс",
  title: "Боковой разговор",
  createFailed: "Не удалось создать боковой разговор. Повторите попытку позже.",
  insertUnavailable: "Поле ввода основного разговора сейчас недоступно для редактирования",
  "action.insertToMain": "Добавить в основной разговор",
  "action.insertedToMain": "Добавлено в основной разговор",
  "archive.undo": "Отменить",
};

/** 葡萄牙文文案。 */
const pt: Record<SidechatKey, string> = {
  command: "Conversa lateral",
  "command.description":
    "Criar uma ramificação a partir do ponto atual e continuar na barra lateral direita",
  "shortcut.noSession": "Abra uma sessão primeiro",
  title: "Conversa lateral",
  createFailed: "Não foi possível criar a conversa lateral. Tente novamente mais tarde.",
  insertUnavailable: "O campo de entrada da conversa principal não pode ser editado agora",
  "action.insertToMain": "Adicionar à conversa principal",
  "action.insertedToMain": "Adicionado à conversa principal",
  "archive.undo": "Desfazer",
};

/** 八语言字典（`LocaleRegistrar.register` 收的就是这一份）。 */
export const SIDECHAT_LOCALES = {
  zh,
  en,
  ja,
  es,
  fr,
  de,
  ru,
  pt,
};
