// 会话编辑的浏览器半状态：按会话懒建一个控制器，界面只拿它的那几个动作。
//
// 编辑 / 重试 = **一次就地截断 + N 次重放**（`POST /sessions/{sessionId}/rewind` + `session/prompt`）：
// 会话原地退回到切点之前，子代理的血缘天然还在（见 ADR「rewind 走就地截断与软删」）。
// 分叉是另一支：不截断、不重放，只走客户端面 `sessions.fork` 复制前缀成新会话。
//
// 交上去的是**这条消息自身的 seq**（`{ sessionId, eventSeq }`）：切点、重放范围与闭合由宿主从日志算。
// 编辑与重试的请求形状**完全一样**（同一份截断），区别只在收尾——原文回填输入框，还是投回 inbox。
//
// 两步的顺序也是判据：**先截断、再回填/重放**。反过来（先回填草稿）会在截断把消息撤掉之前把原文写进输入框，
// 用户看到的是「草稿 + 还没撤掉的那条」，一帧之后才对齐。
//
// 截断是**我们在库里改的**，客户端的事件窗口不会自己知道：所以截断成功后要让客户端把这段日志重新读一遍
// （`refreshAfterRewind`），否则那条被撤掉的消息还挂在界面上。
import { inject, Injectable, Logger } from "@morlay/zephyr";
import {
  SessionController,
  type SessionLiveLogs,
  UiConversationClient,
  UiWorkspace,
} from "@morlay/dsh-conversation/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { remoteNamespaceOf } from "@morlay/zephyr-app/ui";
import type { PromptContentPart } from "@morlay/dsh-session/endpoint";
import { ResponseError } from "@morlay/zephyr-app/api";
import { toPromptParts } from "@morlay/session-rdb/endpoint";
import { BetterSessionApi } from "../better-session.api.ts";
import type { MessageAnchor, SessionEditorFace } from "./session-editor.face.ts";
import {
  createConversationStore,
  readConversationDraft,
} from "@deepseek-ai/dsh-client-ui-conversation/src/client/stores.ts";
import { NS, type SessionEditorTranslate } from "./locales.ts";
import { recordView } from "../shape.ts";
import { Locale } from "@morlay/zephyr-ui/contract";

// 日志里的图片引用（`{type:"image", attachment}`）与读回面要的引用同形：按字段收窄，不做断言。
// 图片 id 是内容寻址的 `sha256:<hex>`，媒体类型只认 wire 接受的四种——其它一律当「放不回去」。
function imageRefOf(value: unknown): Parameters<UiConversationClient["imageUrl"]>[1] | undefined {
  const record = recordView(value);
  if (record === undefined) return undefined;
  const attachmentId = record["attachmentId"];
  const mediaType = record["mediaType"];
  const bytes = record["bytes"];
  const width = record["width"];
  const height = record["height"];
  if (typeof attachmentId !== "string" || typeof mediaType !== "string") return undefined;
  if (typeof bytes !== "number" || typeof width !== "number" || typeof height !== "number")
    return undefined;
  if (!IMAGE_TYPES.has(mediaType) || !/^sha256:[0-9a-f]{64}$/u.test(attachmentId)) return undefined;
  const candidate = { attachmentId, mediaType, bytes, width, height };
  return isImageRef(candidate) ? candidate : undefined;
}

// 逐字段的形状判据：断言成品牌类型会绕开这条判据，所以用谓词收窄。
function isImageRef(value: unknown): value is Parameters<UiConversationClient["imageUrl"]>[1] {
  const record = recordView(value);
  return (
    record !== undefined &&
    typeof record["attachmentId"] === "string" &&
    typeof record["mediaType"] === "string" &&
    typeof record["bytes"] === "number" &&
    typeof record["width"] === "number" &&
    typeof record["height"] === "number"
  );
}
/**
 * 从会话作用域按名字读一个服务。
 *
 * `ctx.sessions.scope(id)` 的类型是上游 `AgentContext`（cordis 那份面），声明里没有 `get`——`get(name)` 是
 * 本仓 `zephyr` 给 cordis `Context` 补的口径（`packages/zephyr/zephyr/src/injection.ts`），运行期那个 ctx
 * 上有（它就是 `ClientSessions` 造的真 ctx）。这里按同一个口径收窄一次，与 `compat/from-cordis` 的读法一致。
 * @param scope - 会话作用域（上游 `AgentContext`）。
 * @param name - 服务名（如 `conversation`）。
 * @returns 该服务；没有这个口径或服务未就绪时 `undefined`。
 */
function serviceOf(scope: object, name: string): unknown {
  // `Reflect.get` 是读「运行期补上来的成员」的正常入口：取到原函数再按原绑定调用（`get` 是 `this` 敏感的）。
  const get = Reflect.get(scope, "get");
  if (typeof get !== "function") return undefined;
  return Reflect.apply(get, scope, [name]);
}

// 撤回回填时能重建的图片类型：就是 wire 接受的那四种（`prompt` 只收 base64 图片或上传回执）。
const IMAGE_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

// `remote.session` 那一面（上游 controller）：本包只用这一个方法（重放那一跳）。
interface SessionNamespaceFace {
  prompt(request: {
    readonly requestId: string;
    readonly sessionId: SessionId;
    readonly mode: "queue";
    readonly content: readonly PromptContentPart[];
  }): Promise<unknown>;
}

/**
 * 方法表里取一个方法并调用（与 `remoteMethodOf` 同一口径：没登记就抛）。
 * @param face - `remote.<namespace>` 的方法表。
 * @param method - 方法名。
 * @param request - 该方法的请求体。
 * @returns 上游方法的应答（未解析）。
 */
function callOf(face: Record<string, unknown>, method: string, request: unknown): Promise<unknown> {
  const handler = face[method];
  if (typeof handler !== "function") {
    throw new Error(`remote.session.${method} 还没有登记（$mount 没跑？）`);
  }
  return Promise.resolve(Reflect.apply(handler, face, [request]));
}

// 截断失败时的可读文案：**不吞码**（`code` 原样带出去，文案按码本地化）。
interface RewindFailure {
  readonly code: string;
  readonly message: string;
}

// 带码的截断失败（`rewindTo` 抛出它，`rewindApplied` 据此把文案留在 face 上）。
class RewindError extends Error {
  readonly failure: RewindFailure;

  constructor(failure: RewindFailure) {
    super(failure.code + "：" + failure.message);
    this.failure = failure;
  }
}

// 一次失败 → `RewindFailure`（码认不出来时保留原文案，别把码弄丢）。
//
// 两条来源：`apiClient` 的 `ResponseError`（统一错误体在 `.errors` 上，域码在第一条），
// 与上游 `session/prompt` 那份 wire 结果（`{ ok: false, error: { code, message } }`）。
function rewindFailureOf(error: unknown): RewindFailure {
  if (error instanceof ResponseError) {
    const descriptor = error.errors[0];
    return {
      code: descriptor?.code ?? "SESSION_REWIND_FAILED",
      message: descriptor?.message ?? error.message,
    };
  }
  const body = recordView(error);
  const code = body?.["code"];
  const message = body?.["message"];
  return {
    code: typeof code === "string" ? code : "SESSION_REWIND_FAILED",
    message: typeof message === "string" ? message : "",
  };
}

/**
 * 目标会话的**持久草稿位**是不是空的 —— 与本文件里 `persistDraft` 的写口同一处。
 *
 * 「空」按语义内容判，不按长度：只敲了空白等于没写；带引用 / 引用的草稿是**有内容**的（用户贴了文件只是还没发）。
 * 读口与写口放一处，是因为它们说的是同一件事（`dsh.conversation.<sessionId>` 那一格），分开写就会漂。
 * @param sessionId - 目标会话。
 * @returns 草稿位为空（含存储不可用读不出来）时 `true`。
 */
export function draftIsEmpty(sessionId: string): boolean {
  // `readConversationDraft` 自己吞掉存储不可用与坏 JSON（给一份空文档），所以这里不套 try：
  // 读不出草稿时按「空」处理，与上游「读不出就是没有草稿」的口径一致。
  const draft = readConversationDraft(SessionId(sessionId));
  return (
    draft.text.trim() === "" && draft.references.length === 0 && (draft.quotes?.length ?? 0) === 0
  );
}
@Injectable()
export class SessionEditorStore {
  private readonly sessions = inject(SessionController);

  /** 会话导航（`uiWorkspace.openSession`）：分叉出来的子会话要成为用户的当前会话。 */
  private readonly workspace = inject(UiWorkspace);

  /** 上游 `remote`：重放那一跳走它的 namespace 面（`session`）。 */
  private readonly remote = inject(RemoteClient);

  private readonly logger = inject(Logger);

  // `Locale.bind(ns)` 给的是 `(key: string) => string`，对得上本包的 `SessionEditorTranslate`（键更窄即可）。
  private readonly locale = inject(Locale);

  // 这一组的 REST 调用面（`apiClient(BetterSessionEndpoint)`）：就地截断走它，不按名字拼 wire。
  private readonly api = inject(BetterSessionApi);

  // 可选：附件读回（`imageUrl`）由上游 ui-conversation 提供；精简装配里没有它就只回填文本。
  private readonly images = inject.optional(UiConversationClient);

  private readonly controllers = new Map<string, SessionEditorController>();

  faceOf(sessionId: string): SessionEditorFace {
    let controller = this.controllers.get(sessionId);
    if (controller === undefined) {
      controller = this.newController(sessionId);
      this.controllers.set(sessionId, controller);
    }
    return controller.face;
  }

  private newController(sessionId: string): SessionEditorController {
    return new SessionEditorController(
      this.sessions,
      this.workspace,
      this.remote,
      this.api,
      this.images,
      this.logger,
      this.locale.bind(NS),
      SessionId(sessionId),
    );
  }
}

class SessionEditorController {
  readonly face: SessionEditorFace;

  private pending = false;

  // 最近一次截断失败的形状（渲染面读它显示文案；成功时清空）。
  private failure: RewindFailure | undefined;

  // 动作**生效了**但要补一句话的地方（渲染面读它）：今天只有一处——
  // 编辑撤回的消息带附件，而附件回填不进输入框（上游草稿位只存文本）。
  private notice: string | undefined;

  constructor(
    private readonly sessions: SessionController,
    /** 分叉成功后切到子会话：那一支的落点在**新**会话，不是被分叉的那个。 */
    private readonly workspace: UiWorkspace,
    private readonly remote: RemoteClient,
    /** REST 调用面：就地截断（`POST /sessions/{sessionId}/rewind`）走它。 */
    private readonly api: BetterSessionApi,
    /** 可选的附件读回面：撤回之后用它把图片重建成草稿附件（没有就只回填文本）。 */
    private readonly images: UiConversationClient | undefined,
    private readonly logger: Logger,
    private readonly t: SessionEditorTranslate,
    private readonly sessionId: SessionId,
  ) {
    this.face = {
      // 重试 = **就地截断到切点** + 重放这条输入（截断与重放是一对，都在 `rewindApplied` 里落定）。
      retry: (anchor) => this.rewindApplied({ anchor, mode: "retry" }),
      // 撤回 = 截断 + 把原文放回输入框（**不重放**：重放了就等于「改了没生效 + 多一条」）。
      recall: (anchor) => this.rewindApplied({ anchor, mode: "recall" }),
      // 分叉：单跳（分叉不重放、不归档），走客户端面 `sessions.fork` —— 子会话当场入目录，切过去不跳。
      fork: (atSeq) =>
        this.applied(async () => {
          this.focus(await this.forkChild(atSeq));
        }),
      lastFailure: () => this.failure,
      lastNotice: () => this.notice,
      editorT: this.t,
    };
  }

  /**
   * `remote.session` 那一面（上游 controller）：重放那一跳（`prompt`）在它上面。
   *
   * **`fork` 不在这里**：它走客户端面 `sessions.fork`（见 {@link forkChild}）。缺面**不静默**：没挂上就抛在
   * 调用处（那一面由 `SessionEndpointClient` 的 `$mount` 发布）。
   * @returns 上游 `session` namespace 的调用面。
   */
  private sessionFace(): SessionNamespaceFace {
    const face = remoteNamespaceOf(this.remote, "session");
    if (face === undefined) {
      throw new Error(
        "remote.session 还没有挂载：装配里要装 `SessionEndpointClient`（它 $mount 上游那份）",
      );
    }
    // 方法表是 Proxy 回落出来的 `Record<string, unknown>`：每个方法按名字取、包一层带签名的适配，
    // 缺了就抛在调用处（缺面不静默）；`Reflect.apply` 保证 `this` 还是那个面。
    return {
      prompt: async (request) => await callOf(face, "prompt", request),
    };
  }

  /**
   * 派生一个子会话：走**客户端面** `sessions.fork`，而不是原始 wire。
   *
   * 两条理由，一条是体验、一条是正确性：
   * - 体验：它在拿到子会话 id 的同一拍把那一行植入客户端目录（`sessions/manager.ts` 的
   *   `recordMutation({ kind: "placeholder" })` + `projectList()`），侧栏分组与随后的 `openSession` 都不等
   *   宿主事件流；直连 wire 时子会话晚一拍出现，用户看到的是跳。
   * - 正确性：`retain` 的 `resolveTarget` 会校验目录（抛 `sessions.retain: unknown session <id>`），
   *   而 `openSession` 内部就是 `retain`。直连 wire 时那一行只能等宿主推的 `api-session/added` 帧先到 ——
   *   帧与 fork 应答的先后是竞态，输的那一次 `openSession` 直接抛「unknown session」。
   * @param atSeq - 派生切点（含）；`undefined` 表示上游的「最新完成回合前缀」（撤回/重试不用它）。
   * @returns 子会话 id。
   */
  private async forkChild(atSeq: number | undefined): Promise<string> {
    return String(
      await this.sessions.fork({
        sessionId: this.sessionId,
        ...(atSeq === undefined ? {} : { atSeq }),
      }),
    );
  }

  /**
   * 就地截断到**这条消息之前**（切点由宿主从日志算）。
   *
   * 调的是**这一组自己的 REST 调用面**（`BetterSessionApi`），不按名字拼 wire：名字拼错只会在运行期
   * 变成「面不存在」，而注入的令牌错会在装配期就炸。
   *
   * 交的是**消息锚点**（身份优先；没有身份时用消息自身的 seq）**而不是** `atSeq`（切点）：客户端拿不到
   * 「本轮第几条用户消息」，在浏览器半算切点就会与库里漂（设计：编辑动作的切点与重放）。
   * @param anchor - 这条消息的锚点（`node.data.messageId`，或 `node.data.seq`）。
   * @param mode - 收尾：`retry` 要重放内容，因此请求里带 `replay`（宿主据此把「重放不了」判在截断之前）。
   * @throws 失败时抛带码的错误（`SESSION_REWIND_*`），由 {@link rewindApplied} 翻成文案。
   */
  private async rewindTo(
    anchor: MessageAnchor,
    mode: "retry" | "recall",
  ): Promise<{ readonly text?: string; readonly content?: readonly unknown[] }> {
    let outcome: unknown;
    try {
      const result = await this.api.rewindSession({
        sessionId: String(this.sessionId),
        body: {
          // 重放意图**必须**随请求交上去：宿主拿它把「内容投不回 wire」判在截断之前（判在之后就丢消息）。
          ...(mode === "retry" ? { replay: true } : {}),
          ...("messageId" in anchor
            ? { retractedUserMessageId: anchor.messageId }
            : { eventSeq: anchor.eventSeq }),
        },
      });
      outcome = result.body;
    } catch (error: unknown) {
      throw new RewindError(rewindFailureOf(error));
    }
    // 宿主交回来的那条消息：编辑用它回填、重试用它重放（动作自己也带不了内容）。
    const retracted = recordView(recordView(outcome)?.["retracted"]);
    const text = retracted?.["text"];
    const content = retracted?.["content"];
    return {
      ...(typeof text === "string" ? { text } : {}),
      ...(Array.isArray(content) ? { content } : {}),
    };
  }

  /**
   * 会话目录的**客户端面**（`binding` / `refreshProjections`）。
   *
   * 契约 `SessionController` 是上游 `@Remote` 面的投影，不含这两格；能力层为它们写了一份窄面
   * （`SessionLiveLogs`，见 `@morlay/dsh-conversation/contract`）。这里**收窄一次**而不是按名字反射读：
   * 写错成员名在编译期就红——`Reflect.get(sessions, "reloadSession")` 那种写法类型与 lint 都看不见，
   * 上一版就是读了一个根本不存在的成员，生产里静默降级了很久。
   * @returns 那份面（两格都可能不存在：精简装配里目录没有客户端面）。
   */
  private liveLogs(): SessionLiveLogs {
    // 一次断言：两套装配的实现都有这两格，缺的是**类型**（`@Remote` 投影不含它们），不是运行期。
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 投影契约不含客户端面，这是唯一的取值方式
    return this.sessions as unknown as SessionLiveLogs;
  }

  /**
   * 截断之后让客户端把这段日志重新读一遍。
   *
   * 截断是在库里改的，客户端的事件窗口不会自己知道：不刷新的话被撤掉的消息还挂在界面上。
   * 口是上游 `LiveSession.resync()`（`session-controller/src/client/sessions/session.ts:584`：清掉旧窗口再重新
   * `open()`）。**曾经读的是 `workspace.reloadSession`，那个成员不存在**（契约与实现都没有）：生产里永远走
   * 下面的 warn，于是 rewind 之后界面一直显示被撤掉的消息；用例因为替身给了生产没有的面而假绿。
   */
  private async refreshAfterRewind(): Promise<void> {
    const logs = this.liveLogs();
    const session = logs.binding?.(this.sessionId)?.session;
    if (session?.resync === undefined) {
      this.logger.warn(
        "截断成功，但客户端没有重读这段日志的口子（会话 %s 的界面可能还显示被撤掉的消息）",
        String(this.sessionId),
      );
      return;
    }
    await session.resync();
    // 投影走另一条流（`session/control`）：软删之后 inbox 这类读面也要重拉，否则「刚撤掉的那一轮还在排队」会留着。
    try {
      await logs.refreshProjections?.(this.sessionId);
    } catch (error: unknown) {
      this.logger.warn("截断后重拉投影失败：%o", error);
    }
  }

  /**
   * 一次**就地截断** + 重放（+ 可选回填）。
   *
   * 两步的顺序是判据：先截断（库里那段真的不在了），再回填草稿 / 重放输入。反过来会在截断之前把原文写进
   * 输入框，用户看到「草稿 + 还没撤掉的那条」。
   * @param plan - 锚点（消息自身的 seq）、要重放的用户内容，以及要回填到输入框的草稿（撤回那一支）。
   * @returns 是否已生效（失败时把可读文案留在 `lastFailure` 上，不吞码）。
   */
  private async rewindApplied(plan: {
    readonly anchor: MessageAnchor;
    readonly mode: "retry" | "recall";
  }): Promise<boolean> {
    // 失败**不吞码**：文案进 `lastFailure`（渲染面读它显示），码原样保留给日志与测试。
    return await this.applied(async () => {
      this.notice = undefined;
      let retracted: { readonly text?: string; readonly content?: readonly unknown[] } = {};
      try {
        retracted = await this.rewindTo(plan.anchor, plan.mode);
      } catch (error: unknown) {
        const failure = error instanceof RewindError ? error.failure : rewindFailureOf(error);
        this.failure = failure;
        this.logger.warn("就地截断失败（%s）：%s", failure.code, failure.message);
        throw error;
      }
      this.failure = undefined;
      // 截断已经落定：从这里往后失败**不是**「编辑没生效」，而是「撤回之后的收尾失败」——
      // 文案必须把这两件事分开说，否则用户会以为日志没动（真机上正是这么误判的：截断其实生效了、
      // 32 条事件已经软删，界面只说「没有生效」）。
      try {
        // 内容由宿主给（动作只带消息身份）：编辑回填它的文本，重试重放它的内容块。
        if (plan.mode === "recall") {
          if (retracted.text !== undefined && retracted.text !== "") {
            this.setComposerDraft(String(this.sessionId), retracted.text);
          }
          // 附件跟着回去：图片按内容寻址取回字节、重建成草稿附件（输入框里那几个 chip）。
          // 库里的对象没删（撤回是软删），所以取得到；取不回的（文件类附件没有浏览器读口）才提示。
          const restored = await this.restoreAttachments(retracted.content);
          if (restored.skipped > 0) {
            this.notice = this.t("edit.attachmentsNotRefilled", { count: restored.skipped });
            this.logger.warn(
              "撤回的消息有 %d 个附件没能放回输入框（库里的对象保留）",
              restored.skipped,
            );
          }
        } else if (retracted.content !== undefined) {
          // 重放走**上游会话对象自己的投递口**（`sessions.binding(id).session.prompt`）：
          // 上游 `ui-conversation` 的发送也是这一条（`ISession.prompt(content, mode, signal, requestId)`）。
          // 不用 `remote.session` 命名空间 —— 那一面只有装了会话域客户端行（`SessionEndpointClient` 的
          // `$mount`）才存在，dsh 原版没有那一行：真机上就是「截断成功、重放报面没接上」。
          // 目录畸形（连 binding 都没有）也要落到下面那条**指名**的码上，不能变成通用的 SESSION_REWIND_FAILED。
          let live;
          try {
            live = this.sessions.binding(this.sessionId)?.session;
          } catch (error: unknown) {
            throw new RewindError({
              code: "SESSION_EDITOR_REPLAY_UNAVAILABLE",
              message:
                "会话目录没有 binding 面（装配畸形）：" +
                (error instanceof Error ? error.message : String(error)),
            });
          }
          if (live === undefined) {
            throw new RewindError({
              code: "SESSION_EDITOR_REPLAY_UNAVAILABLE",
              message: "会话还没绑定（sessions.binding 没有 session 面），这一条输入没能重新投递",
            });
          }
          const outcome = recordView(
            await live.prompt(
              [...toPromptParts(retracted.content)],
              "queue",
              new AbortController().signal,
            ),
          );
          // 上游这个口自己带结果封装（`RemoteResult`）：失败体在 `error` 上，原样透出它的码。
          if (outcome?.["ok"] === false) {
            throw new RewindError(rewindFailureOf(outcome["error"]));
          }
        }
        await this.refreshAfterRewind();
      } catch (error: unknown) {
        const failure = error instanceof RewindError ? error.failure : rewindFailureOf(error);
        const reason =
          failure.message !== ""
            ? failure.message
            : error instanceof Error
              ? error.message
              : String(error);
        this.failure = {
          code: failure.code,
          message: "会话已撤回，但撤回之后的收尾失败：" + reason,
        };
        this.logger.warn("撤回之后的收尾失败（%s）：%s", failure.code, reason);
        throw error;
      }
    });
  }

  /**
   * 跑一次动作：在途门控 + 失败吞成 `false`（三个动作的唯一出口）。
   *
   * 在途门控是判据：截断与重放是一对，第二次会在已经截过的日志上再截一遍；分叉则会多出一个孤儿会话。
   * @param run - 动作本身（成功即生效，不需要返回值：草稿与重放都在里面落定）。
   * @returns 是否生效；在途或被吞掉的失败给 `false`。
   */
  private async applied(run: () => Promise<void>): Promise<boolean> {
    if (this.pending) return false;
    this.pending = true;
    try {
      await run();
      return true;
    } catch (error: unknown) {
      this.logger.warn("会话编辑失败：%o", error);
      return false;
    } finally {
      this.pending = false;
    }
  }

  /**
   * 切到分叉出来的子会话：那一支的落点在**新**会话（上游 `onBranch` 之后也是这么做的）。
   * @param sessionId - `fork` 带出的子会话 id。
   */
  private focus(sessionId: string): void {
    this.workspace.openSession(SessionId(sessionId));
  }

  /**
   * 撤回之后把附件放回输入框：图片按内容寻址取回字节、重建成草稿附件；文件类没有浏览器读口。
   *
   * 为什么这样能成：日志里的附件是 `sha256:` 引用，撤回是软删所以对象还在；`UiConversation.imageUrl`
   * 给的是浏览器能读的 URL（blob），取回字节就能用上游控制器同一条路（`createDrafts` + `addAttachments`）
   * 把草稿附件挂回输入框——与用户自己拖一张图进来是同一份对象。
   * 输入框解析不到（界面还没为这个会话建壳）时不静默：返回 skipped，由调用方落提示。
   * @param content - 被撤回那条消息的内容块（宿主给的 `retracted.content`）。
   * @returns 放回去的附件数与被跳过的附件数。
   */
  private async restoreAttachments(
    content: readonly unknown[] | undefined,
  ): Promise<{ readonly restored: number; readonly skipped: number }> {
    if (content === undefined) return { restored: 0, skipped: 0 };
    const files: File[] = [];
    let skipped = 0;
    for (const raw of content) {
      const block = recordView(raw);
      const type = block?.["type"];
      if (type === "file") {
        // 文件类附件没有「交给浏览器读」的口（附件面只服务图片），只能让用户重新附加。
        skipped += 1;
        continue;
      }
      if (type !== "image") continue;
      const file = await this.imageFileOf(recordView(block?.["attachment"]));
      if (file === undefined) {
        skipped += 1;
        continue;
      }
      files.push(file);
    }
    if (files.length === 0) return { restored: 0, skipped };
    // 输入面与造草稿的口都在会话作用域里（与 `setComposerDraft` 同一个服务）：解析不到就整批跳过。
    const scoped = this.sessions.scope(this.sessionId);
    const conversation =
      scoped === undefined ? undefined : recordView(serviceOf(scoped, "conversation"));
    const createDrafts = conversation?.["createDrafts"];
    const forScope = recordView(conversation?.["input"])?.["for"];
    if (
      conversation === undefined ||
      typeof createDrafts !== "function" ||
      typeof forScope !== "function"
    ) {
      return { restored: 0, skipped: skipped + files.length };
    }
    const target = recordView(Reflect.apply(forScope, recordView(conversation["input"]), [scoped]));
    const addAttachments = target?.["addAttachments"];
    if (target === undefined || typeof addAttachments !== "function") {
      return { restored: 0, skipped: skipped + files.length };
    }
    // `uploadImages: true`：与用户拖图进来同一条（上传一次，宿主按内容寻址去重）。
    const drafts = Reflect.apply(createDrafts, conversation, [this.sessionId, files, true]);
    const ids = Array.isArray(drafts)
      ? drafts.map((draft) => recordView(draft)?.["id"]).filter((id) => typeof id === "string")
      : [];
    if (ids.length === 0) return { restored: 0, skipped: skipped + files.length };
    const accepted = Reflect.apply(addAttachments, target, [ids]) === true;
    return accepted
      ? { restored: ids.length, skipped }
      : { restored: 0, skipped: skipped + files.length };
  }

  /**
   * 一张图片的字节：`imageUrl` 给的是浏览器能读的 URL，取回来包成 `File` 交给上游造草稿。
   * @param attachment - 日志里的图片引用（`{attachmentId, mediaType, bytes, width, height}`）。
   * @returns 重建好的文件；读不回来（没有读回面 / 形状不认识 / 取字节失败）时 `undefined`。
   */
  private async imageFileOf(attachment: unknown): Promise<File | undefined> {
    const ref = imageRefOf(attachment);
    if (ref === undefined || this.images === undefined) return undefined;
    try {
      const url = await this.images.imageUrl(this.sessionId, ref);
      if (url === "") return undefined;
      const response = await fetch(url);
      if (!response.ok) return undefined;
      const blob = await response.blob();
      const { mediaType } = ref;
      const name =
        mediaType === "image/jpeg" ? "image.jpg" : "image." + mediaType.slice("image/".length);
      return new File([blob], name, { type: mediaType });
    } catch (error: unknown) {
      // 取字节失败不是撤回失败：撤回已经落定，这里只决定「附件能不能放回输入框」。
      this.logger.warn("撤回的图片没能取回：%o", error);
      return undefined;
    }
  }
  /**
   * 把草稿写到**目标会话**的草稿位（撤回的落点就是被撤的那个会话：原文回到它自己的输入框）。
   *
   * 判据只有一条：目标会话现在**能不能解析**（`sessions.scope`）。
   * - 能：写它的输入面，composer 在就立刻可见；
   * - 不能（界面还没为它建壳）：写它的**持久草稿位**，导航把它打开时上游自己读回。
   *
   * 两条都不「拿不到就跳过」—— 静默跳过正是「撤回之后输入框还是空的」那个 bug。
   * @param sessionId - 目标会话。
   * @param text - 要回填的草稿。
   */
  private setComposerDraft(sessionId: string, text: string): void {
    const scoped = this.sessions.scope(SessionId(sessionId));
    if (scoped === undefined) {
      this.persistDraft(sessionId, text);
      return;
    }
    // 输入面是作用域里的服务（运行期补上来的成员）：按记录读，缺哪一跳都走同一份交接。
    const input = recordView(recordView(serviceOf(scoped, "conversation"))?.["input"]);
    const forScope = input?.["for"];
    if (input === undefined || typeof forScope !== "function") {
      this.persistDraft(sessionId, text);
      return;
    }
    const target = recordView(Reflect.apply(forScope, input, [scoped]));
    const setDraft = target?.["setDraft"];
    if (target === undefined || typeof setDraft !== "function") {
      // 作用域在、输入面没挂上：与「解析不到」同一份交接（不是丢掉）。
      this.persistDraft(sessionId, text);
      return;
    }
    Reflect.apply(setDraft, target, [text]);
  }

  /**
   * 交给目标会话的**持久草稿位**：用官方的会话 store 写（`createConversationStore().create(sessionId)`）。
   *
   * 键与 state 形状都不由本包拼：`create(scopeKey)` 自己落到 `dsh.conversation.<sessionId>`，并先读回已有值
   * 再改 `draft`（`view` / `viewRequest` 因此原样保留）。界面为这个会话建壳时，上游 `shellFor` 按 id 读回
   * 它（`input/hub.ts` 的 `readConversationDraft`）。
   *
   * 这不是「待办标记」：没有谁欠着清它。composer 起来之后自己把它读成当前草稿，
   * 之后由它自己的持久化写回（`bindDraftPersistence`）。
   * @param sessionId - 目标会话。
   * @param text - 要交接的草稿。
   */
  private persistDraft(sessionId: string, text: string): void {
    try {
      // 建出来的实例写完就丢：`StoreInstance` 没有 `dispose`，它的订阅只挂在自己那份 store 上
      // （没有全局登记、没有定时器），丢掉引用即可回收。
      createConversationStore().create(sessionId).actions.setDraft(text);
    } catch (error: unknown) {
      // 存储不可用（无 `localStorage` / 配额 / 私密模式）时写盘会抛：交接失败只留痕，撤回本身仍是生效的。
      this.logger.warn("草稿交接失败（持久草稿位写不进去）：%o", error);
    }
  }
}
