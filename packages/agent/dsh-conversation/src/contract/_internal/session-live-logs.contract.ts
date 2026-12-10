// 会话目录的**客户端面**：活日志（`binding(id).session`）与它的重读口。
//
// 为什么它不在 `SessionController` 契约里：那个契约是上游 `@Remote` 面的投影（`session/list`、`session/prompt`
// 这些**宿主端点**），而 `binding` / `refreshProjections` / `resync` 是**浏览器里**的事，上游没把它们挂到
// `@Remote` 面上——`SessionBinding.session` 的静态类型也只是「对外面」（`SessionFace = ISession &
// ObservableSnapshot`，见 `session-controller/src/client/contract/session.ts:174`），不含 `resync()`。
//
// 那 `resync()` 是什么：`Session`（具体类）上的「清掉旧窗口再重新 open」（`.../client/sessions/session.ts:584`）。
// 谁需要它：**在库里改过日志的一方**——`sessionEdit/rewind` 之后客户端的事件窗口不会自己知道，
// 不重建窗口，界面就一直显示已经被截断掉的那一轮。上游自己的触发点是「地址换代」，不是「日志被截断」，
// 所以这条能力只能由知道截断发生了的这一侧（我们）显式调。
//
// **收成一个类型，是为了让写错的成员名在编译期就红**：`Reflect.get(sessions, "reloadSession")` 那种写法
// 类型与 lint 都看不见——上一版就是读了一个根本不存在的成员，生产里静默降级了几个月。
// 会话身份从**能力层的出口**取（`@morlay/dsh-session/contract`）：`@deepseek-ai/dsh-session` 那一面已经有 owner，
// 我们这一层再直接引它的 `/types` 就是「同一个上游面两个本地 owner」（audit 的上游包唯一化判据）。
import type { SessionId } from "@morlay/dsh-session/contract";

/** 活日志窗口的重读口（上游 `Session.resync()`）。 */
export interface SessionLogWindow {
  /**
   * 重建这个窗口：清掉已打开的历史再重新 `open()`。
   * @returns 重建完成。
   */
  resync(): Promise<void>;
}

/** 一个会话的活绑定里本仓用得到的那几格（`SessionBinding` 的子集）。 */
export interface SessionLiveBinding {
  /** 那个会话的活日志面。 */
  readonly session: SessionLogWindow;
}

/**
 * 会话目录的客户端面：**按 id 借活绑定**与**重拉投影**。
 *
 * 两套装配的实现都有这两格（`dsh` 形态是上游 `ClientSessions`，本仓装配是
 * `SessionControllerDefault`），但它们不在 `@Remote` 投影里，所以这里显式写一份窄面。
 */
export interface SessionLiveLogs {
  /**
   * 借一个已经 retain 过的活绑定（不延长它的生命周期）。
   * @param id - 会话身份。
   * @returns 活绑定；这一代还没 retain 时 `undefined`。
   */
  binding?(id: SessionId): SessionLiveBinding | undefined;
  /**
   * 重拉这个会话的投影（`inbox` 这类读面）。
   * @param id - 会话身份。
   * @returns 重拉完成。
   */
  refreshProjections?(id: SessionId): Promise<void>;
}
