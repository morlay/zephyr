// 会话域的**稳定失败码**及其**载体**：wire 上的 `error.code` 就是它，端点不翻译、客户端按码分派。
//
// 为什么在最底层：抛出方既有数据面（`data/errors.ts`）也有端点面的纯函数（`endpoint/cut.ts`），
// 消费方是浏览器半的文案映射——而浏览器半只许从 `./endpoint` 取，端点面只许引 `contract`（面矩阵）。
// 所以码与它的错误类型都放在这里，`contract/index.ts` 聚合端口时不带它，由 `./endpoint` 转出一份。
//
// 按能力分组：读（QUERY_*）、导入（IMPORT_*）、编辑（EDITOR_*）、落盘（CONCURRENT_WRITER / EVENT_REJECTED）、
// 管理面（NOT_FOUND / LIVE / NOT_ARCHIVED / 整理 / 修法 / 列表与用量的入参）、
// 库层（STORAGE_INCOMPATIBLE）。
export type SessionStoreFailure =
  // 读面：目标不存在 / 查询参数不合法 / 搜索没开。
  | "SESSION_NOT_FOUND"
  | "SESSION_QUERY_SESSION_NOT_FOUND"
  | "SESSION_QUERY_EVENT_NOT_FOUND"
  | "SESSION_QUERY_INVALID_WINDOW"
  | "SESSION_QUERY_READ_WINDOW_MAX"
  | "SESSION_QUERY_SEARCH_DISABLED"
  // 写面：位点冲突（跨实例有别的写者）。
  //
  // 「事件体被上游词表拒绝」没有域码：上游契约套件按**类型**钉住那条（`SessionFormatUnsupportedError`，
  // 见 `persistence-contract.spec.ts`），换类型或往那个错误上挂 code 都会让契约红；而这条错误也走不到
  // wire（导入在解析阶段就按 `SESSION_IMPORT_MALFORMED_LOG` 拒了，写句柄是进程内的）。留一个永远取不到的
  // 码只会让「按码分派」的人扑空——判据见 `data/__tests__/errors.spec.ts` 的「保留上游身份」。
  | "SESSION_CONCURRENT_WRITER"
  // 导入：目标有写句柄 / 包太大 / 形状不对 / 不是会话导出包（解不开的 zip）。
  //
  // `SESSION_IMPORT_INVALID_PACKAGE` 是「**所选文件不是会话导出包**」（zip 解不开），不是「目标未归档」：
  // 归档前置只在调用方（页面不给覆盖导入入口，也就没有这个前置），宿主只判写句柄。码名与用途要对得上，
  // 别按「NOT_ARCHIVE = 目标未归档」去读它。
  | "SESSION_IMPORT_LIVE"
  | "SESSION_IMPORT_TOO_LARGE"
  | "SESSION_IMPORT_NO_ARTIFACT"
  | "SESSION_IMPORT_MALFORMED_LOG"
  | "SESSION_IMPORT_INCOMPLETE"
  | "SESSION_IMPORT_INVALID_PACKAGE"
  // 取消：POST /jobs/{jobId}/cancel 给在飞的作业置位，导入与整理都在起手之前退出（库里一行没动）。
  | "SESSION_IMPORT_CANCELLED"
  | "SESSION_ORGANIZE_CANCELLED"
  // 管理面：删除的三条拒绝理由、整理、修法、列表与用量的入参。
  | "SESSION_LIVE"
  | "SESSION_NOT_ARCHIVED"
  | "SESSION_ORGANIZE_LIVE"
  | "SESSION_FLUSH_FAILED"
  | "SESSION_REPAIR_INVALID_ACTION"
  | "SESSION_ROWS_INVALID_PAGE"
  | "SESSION_USAGE_INVALID_RANGE"
  // rewind（就地截断 / 恢复）的四条：越界、正在跑、seq 被占用、切点落在继承前缀里。
  | "SESSION_REWIND_OUT_OF_RANGE"
  | "SESSION_REWIND_LIVE"
  | "SESSION_REWIND_TAKEN"
  | "SESSION_REWIND_IN_PREFIX"
  // 有子会话还在借这段前缀（截断 / 整段重写被拒）：删掉尾巴会让它们的读面静默变短。
  | "SESSION_PREFIX_IN_USE"
  // 整理的前缀完整性断言：父的日志视图覆盖不了 `[0, upto_seq]`，继承行已保留。
  | "SESSION_PREFIX_INCOMPLETE"
  // 库层：版本或身份对不上（这份库不是本构建认识的会话库）。
  | "SESSION_STORAGE_INCOMPATIBLE"
  // 编辑面：重放面不可用。
  | "SESSION_EDITOR_REPLAY_UNAVAILABLE"
  // 编辑面：这条消息的内容**重放不了**（带附件：日志里是引用，`prompt` 只收 base64 / 上传回执）。
  // 判在**截断之前**——判在之后的话，撤回会把那条消息连同它的附件一起软删掉（真机事故）。
  | "SESSION_EDITOR_UNREPLAYABLE"
  // 编辑面：撤回的目标不是一条人发的用户消息（切点算不出来）。
  | "SESSION_EDIT_TARGET_NOT_FOUND";

/**
 * 一次失败的域语义：码是稳定面，message 只给人看，cause 是原因链（库层错误在里面）。
 *
 * home 在这里而不是 `data/errors.ts`：切点计算（`endpoint/cut.ts`，纯函数、浏览器半同构）也要抛域码，
 * 而端点面只许引 `contract`——两个抛出方必须是同一份错误类型，否则「一条失败通道」就成了两条。
 */
export class SessionStoreError extends Error {
  constructor(
    readonly code: SessionStoreFailure,
    message: string,
    options?: { readonly cause?: unknown },
  ) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = "SessionStoreError";
  }
}
