// 会话编辑的浏览器半状态：按会话懒建一个控制器，界面只拿它的那几个动作。
//
// 动作 = **一次就地截断 + N 次重放**（`sessionEdit/rewind`）。编辑 / 重试不再派生新会话：
// 父会话原地退回到该轮之前，子代理的血缘天然还在（见 ADR「rewind 走就地截断与软删」）。
//
// 两步的顺序也是判据：**先截断、再回填/重放**。反过来（先回填草稿）会在截断把消息撤掉之前把原文写进输入框，
// 用户看到的是「草稿 + 还没撤掉的那条」，一帧之后才对齐。
//
// 截断是**我们在库里改的**，客户端的事件窗口不会自己知道：所以截断成功后要让客户端把这段日志重新读一遍
// （`refreshAfterRewind`），否则那条被撤掉的消息还挂在界面上。
import { inject, Injectable, Logger } from "@morlay/zephyr";
import { SessionController, UiWorkspace } from "@morlay/dsh-conversation/contract";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { Locale, RemoteClient } from "@morlay/zephyr-app/ui";
import { remoteNamespaceOf } from "@morlay/zephyr-app/ui";
import type { PromptContentPart } from "@morlay/dsh-session/endpoint";
import {
  deriveAndReplay,
  toPromptParts,
  type DeriveDeps,
  type MessageContentBlock,
} from "./session-editor.derive.ts";
import { SessionEditEndpoint } from "@morlay/session-rdb/endpoint";
import type { SessionEditorFace } from "./session-editor.face.ts";
import {
  createConversationStore,
  readConversationDraft,
} from "@deepseek-ai/dsh-client-ui-conversation/src/client/stores.ts";
import { NS, type SessionEditorTranslate } from "./locales.ts";
import { recordView } from "../shape.ts";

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

// `remote.session` 那一面（上游 controller）：本包只用这四个方法。
interface SessionNamespaceFace {
  create(request: Record<string, never>): Promise<unknown>;
  prompt(request: {
    readonly requestId: string;
    readonly sessionId: SessionId;
    readonly mode: "queue";
    readonly content: readonly PromptContentPart[];
  }): Promise<unknown>;
  /** 读一次投影快照（取子会话待发输入的 id）。 */
  projections(request: { readonly sessionId: SessionId }): Promise<unknown>;
  /** 删一条待发输入（`itemId` 在 wire 上是裸字符串）。 */
  updateQueue(request: {
    readonly sessionId: SessionId;
    readonly itemId: string;
    readonly action: { readonly kind: "remove" };
  }): Promise<unknown>;
}

/**
 * 方法表里取一个方法并调用（与 `remoteMethodOf` 同一口径：没登记就抛）。
 * @param face - `remote.<namespace>` 的方法表。
 * @param method - 方法名。
 * @param request - 该方法的请求体。
 * @returns 上游方法的应答（未解析）。
 */
function callOf(
  face: Record<string, unknown>,
  method: string,
  request: unknown,
): Promise<unknown> {
  const handler = face[method];
  if (typeof handler !== "function") {
    throw new Error(`remote.session.${method} 还没有登记（$mount 没跑？）`);
  }
  return Promise.resolve(Reflect.apply(handler, face, [request]));
}

/**
 * rewind 的切点：该轮 `turn/start` 的 seq **本身**（`rewind` 的 `atSeq` 是**不含**切点）。
 *
 * 与 fork 的口径**差一格**（fork 的 `atSeq` 含切点，所以它算的是 `turnStartSeq - 1`）：别混用。
 * 另外 `atSeq = 0`（撤掉第一轮）对 rewind 是**合法值**，而 fork 的 `undefined` 表示「空前缀 -> 走 create」。
 * @param turnStartSeq - 该轮 `turn/start` 的 seq。
 * @returns `rewind` 的切点。
 */
function rewindAtSeqOf(turnStartSeq: number): number {
  return turnStartSeq;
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

// wire 上的错误体 → `RewindFailure`（码认不出来时保留原文案，别把码弄丢）。
function rewindFailureOf(error: unknown): RewindFailure {
  const body = recordView(error);
  const code = body?.["code"];
  const message = body?.["message"];
  return {
    code: typeof code === "string" ? code : "SESSION_REWIND_FAILED",
    message: typeof message === "string" ? message : "",
  };
}

/**
 * 上游组方法的应答：`RemoteResult`（`{ ok, value }`）取 `value`，失败抛。
 * @param result - 上游方法的原样返回值。
 * @param what - 端点名（报错文案用）。
 * @returns 应答里的值。
 * @throws 上游回了失败，或应答里没有值。
 */
function valueOf(result: unknown, what: string): unknown {
  const outcome = recordView(result);
  if (outcome === undefined) throw new Error(`${what}：没有应答`);
  if (outcome["ok"] === false) {
    const error = recordView(outcome["error"]);
    const message = error?.["message"];
    throw new Error(typeof message === "string" ? message : `${what} 失败`);
  }
  const value = outcome["value"];
  if (value === undefined) throw new Error(`${what}：没有返回值`);
  return value;
}

/**
 * `session/create` 应答里的子会话 id（`value.sessionId`）；形状对不上就当没有。
 * @param value - `valueOf` 取出的 `value`。
 * @returns `{ sessionId }` 或空对象。
 */
function createdSessionOf(value: unknown): { readonly sessionId?: string } {
  const sessionId = recordView(value)?.["sessionId"];
  return typeof sessionId === "string" ? { sessionId } : {};
}

/**
 * wire 应答的失败面：`ok === false` 时给出 `{ code, message }`，其余（含没有应答）当成功。
 * @param result - 上游方法的原样返回值。
 * @returns 失败码与文案；成功时 `undefined`。
 */
function failureOf(result: unknown): { readonly code: string; readonly message: string } | undefined {
  const outcome = recordView(result);
  if (outcome === undefined || outcome["ok"] !== false) return undefined;
  const error = recordView(outcome["error"]);
  const code = error?.["code"];
  const message = error?.["message"];
  return {
    code: typeof code === "string" ? code : "",
    message: typeof message === "string" ? message : "",
  };
}

/**
 * 一份投影快照里**待发输入**的 id（`inbox` 的两条队列）。
 *
 * wire 上是 JSON（`InboxWireState` 的条目就是 `JsonValue`）：按结构读、按判别式取 `id`，不信类型标签。
 * `next-turn` 排在 `next-step` 之前，与上游 `claim` 的交付顺序一致。
 * @param projections - `session/projections` 的原文（`values.inbox`）。
 * @returns 待发输入的 id（不是字符串的一律跳过）。
 */
function pendingIdsOf(projections: unknown): string[] {
  const inbox = recordView(recordView(projections)?.["values"])?.["inbox"];
  const queues = recordView(inbox);
  if (queues === undefined) return [];
  const ids: string[] = [];
  for (const target of ["next-turn", "next-step"]) {
    const rows = queues[target];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const id = recordView(row)?.["id"];
      if (typeof id === "string") ids.push(id);
    }
  }
  return ids;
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
    draft.text.trim() === "" &&
    draft.references.length === 0 &&
    (draft.quotes?.length ?? 0) === 0
  );
}
@Injectable()
export class SessionEditorStore {
  private readonly sessions = inject(SessionController);

  /** 会话导航（`uiWorkspace.openSession`）：派生出来的子会话要成为用户的当前会话。 */
  private readonly workspace = inject(UiWorkspace);

  /** 上游 `remote`：派生三跳都走它的 namespace 面（`session` / `workspace`）。 */
  private readonly remote = inject(RemoteClient);

  private readonly logger = inject(Logger);

  // `Locale.bind(ns)` 给的是 `(key: string) => string`，对得上本包的 `SessionEditorTranslate`（键更窄即可）。
  private readonly locale = inject(Locale);

  // 这一组自己的契约实例（客户端行 `session-edit.endpoint.client.ts` 发布 `remote.sessionEdit`）：
  // 注入令牌而不是按名字拼 wire——名字拼错只会在运行期变成「面不存在」。
  private readonly sessionEdit = inject(SessionEditEndpoint);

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
      this.sessionEdit,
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

  constructor(
    private readonly sessions: SessionController,
    /** 派生成功后切到子会话：动作的落点在**新**会话，不是被派生的那个。 */
    private readonly workspace: UiWorkspace,
    private readonly remote: RemoteClient,
    /** `sessionEdit` 组的契约实例：就地截断走它。 */
    private readonly sessionEdit: SessionEditEndpoint,
    private readonly logger: Logger,
    private readonly t: SessionEditorTranslate,
    private readonly sessionId: SessionId,
  ) {
    this.face = {
      // 重试 = **就地截断到该轮之前** + 重放这条输入（不再派生、不再归档）。
      retry: (turnStartSeq, replay) =>
        this.rewindApplied({ atSeq: rewindAtSeqOf(turnStartSeq), replay: [replay] }),
      // 撤回 = 截断 + 把原文放回输入框（**不重放**：重放了就等于「改了没生效 + 多一条」）。
      recall: (texts, turnStartSeq) =>
        this.rewindApplied({
          atSeq: rewindAtSeqOf(turnStartSeq),
          replay: [],
          draft: texts.join("\n\n"),
        }),
      // 分叉：单跳（分叉不重放、不归档），走客户端面 `sessions.fork` —— 子会话当场入目录，切过去不跳。
      fork: (atSeq) =>
        this.applied(async () => {
          const childId = await this.forkChild(atSeq);
          this.focus(childId);
          return childId;
        }),
      lastFailure: () => this.failure,
      editorT: this.t,
    };
  }

  /**
   * `remote.session` 那一面（上游 controller）：`create` 与 `prompt` 在它上面。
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
      create: async (request) => await callOf(face, "create", request),
      prompt: async (request) => await callOf(face, "prompt", request),
      projections: async (request) => await callOf(face, "projections", request),
      updateQueue: async (request) => await callOf(face, "updateQueue", request),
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
   * 清掉派生出来的子会话**继承来的**待发输入（两跳 wire，都是用户级操作）。
   *
   * 只在这条派生链里做，因为**只有我们知道切点的语义**：`atSeq = turnStartSeq - 1` 正好落在「入队」那条事件上，
   * 而「领取」在 `turn/start` 之后 —— 于是子会话继承了入队、丢了领取，折叠出一条没人领的输入。上游 `fork` 只复制
   * 日志前缀（`commands.fork` 里没有一行 inbox 代码），这是副作用；但修它**不在上游适配层**
   * （`packages/agent/AGENTS.md` ③：那一层不改变上游行为），所以在扩展侧当消费方补。
   *
   * 走的两跳与用户在 QueueDock 上删一条排队消息完全相同：读 `session/projections` 拿 id → `session/updateQueue`
   * `{ kind: "remove" }`。落到子会话日志里是一条取消 splice（`agent/inbox/spliced`），折叠回到空、两侧配平。
   * @param childId - 刚派生出来的子会话。
   */
  private async dropPending(childId: string): Promise<void> {
    const face = this.sessionFace();
    const sessionId = SessionId(childId);
    const pending = valueOf(await face.projections({ sessionId }), "session/projections");
    for (const itemId of pendingIdsOf(pending)) {
      const failure = failureOf(
        await face.updateQueue({ sessionId, itemId, action: { kind: "remove" } }),
      );
      // 已开始发送 / 已被领取的那条回 `session/queue-item-not-found`：收敛，不是失败。
      if (failure !== undefined && failure.code !== "session/queue-item-not-found") {
        throw new Error(failure.message !== "" ? failure.message : "session/updateQueue 失败");
      }
    }
  }

  /**
   * 派生三件 + 一个 id 铸造器（一次绑好，三个动作共用同一个口径）。
   *
   * 面在**调用时**取（`remoteNamespaceOf` 是 Reflect 读）：缺面时抛出点就落在这个动作上，不漂到别的动作。
   * @returns `deriveAndReplay` 的依赖。
   */
  private deriveDeps(): DeriveDeps {
    return {
      create: async (request) =>
        createdSessionOf(valueOf(await this.sessionFace().create(request), "session/create")),
      fork: async (request) => ({ sessionId: await this.forkChild(request.atSeq) }),
      dropPending: async (childId) => await this.dropPending(childId),
      prompt: async (request) => {
        valueOf(
          await this.sessionFace().prompt({ ...request, sessionId: SessionId(request.sessionId) }),
          "session/prompt",
        );
      },
      // 每条 prompt 的去重键**各铸一个**：重复会让第二条被上游当成同一条拒掉。
      mintRequestId: () => crypto.randomUUID(),
    };
  }

  /**
   * 就地截断到 `atSeq`（`[0, atSeq)` 保留）。
   *
   * 调的是**这一组自己的契约实例**（`SessionEditEndpoint` 的客户端行发布 `remote.sessionEdit`），不按名字拼 wire：
   * 名字拼错只会在运行期变成「面不存在」，而注入的令牌错会在装配期就炸。
   * @param atSeq - 切点（**不含**）。
   * @throws 失败时抛带码的错误（`SESSION_REWIND_*`），由 {@link rewindApplied} 翻成文案。
   */
  private async rewindTo(atSeq: number): Promise<void> {
    const result = await this.sessionEdit.rewind({ sessionId: String(this.sessionId), atSeq });
    const outcome = recordView(result);
    if (outcome?.["ok"] === false) {
      throw new RewindError(rewindFailureOf(outcome["error"]));
    }
  }

  /**
   * 截断之后让客户端把这段日志重新读一遍。
   *
   * 截断是在库里改的，客户端的事件窗口不会自己知道：不刷新的话被撤掉的消息还挂在界面上。
   * 走 `sessions.reload`（目录那一层的重读口）；没有这一面时**不静默**——留 warn 并把失败说清。
   */
  private async refreshAfterRewind(): Promise<void> {
    const reload = Reflect.get(this.workspace, "reloadSession");
    if (typeof reload !== "function") {
      this.logger.warn(
        "截断成功，但客户端没有重读这段日志的口子（会话 %s 的界面可能还显示被撤掉的消息）",
        String(this.sessionId),
      );
      return;
    }
    await Reflect.apply(reload, this.workspace, [this.sessionId]);
  }

  /**
   * 一次**就地截断** + 重放（+ 可选回填）。
   *
   * 两步的顺序是判据：先截断（库里那段真的不在了），再回填草稿 / 重放输入。反过来会在截断之前把原文写进
   * 输入框，用户看到「草稿 + 还没撤掉的那条」。
   * @param plan - 切点、要重放的用户内容，以及要回填到输入框的草稿（撤回那一支）。
   * @returns 是否已生效（失败时把可读文案留在 `lastFailure` 上，不吞码）。
   */
  private async rewindApplied(plan: {
    readonly atSeq: number;
    readonly replay: readonly (readonly MessageContentBlock[])[];
    readonly draft?: string;
  }): Promise<boolean> {
    // 失败**不吞码**：文案进 `lastFailure`（渲染面读它显示），码原样保留给日志与测试。
    return await this.applied(async () => {
      try {
        await this.rewindTo(plan.atSeq);
      } catch (error: unknown) {
        const failure = error instanceof RewindError ? error.failure : rewindFailureOf(error);
        this.failure = failure;
        this.logger.warn("就地截断失败（%s）：%s", failure.code, failure.message);
        throw error;
      }
      this.failure = undefined;
      if (plan.draft !== undefined) this.setComposerDraft(String(this.sessionId), plan.draft);
      for (const content of plan.replay) {
        await this.sessionFace().prompt({
          requestId: crypto.randomUUID(),
          sessionId: this.sessionId,
          mode: "queue",
          content: [...toPromptParts(content)],
        });
      }
      await this.refreshAfterRewind();
      return true;
    });
  }

  /**
   * 一次派生 + 重放（+ 可选回填），然后**切到子会话、再归档源会话**。
   *
   * 四步的顺序是体验判据（见文件头）：回填在 `focus` 之前（切会话是导航触发点，`openSession` 同步签名、
   * 异步生效），归档在 `focus` 之后（否则 `archiveSession` 的 `clearMain()` 会先把主视图清空）。
   * @param plan - 切点、要重放的用户内容，以及要回填到子会话输入框的草稿（撤回那一支）。
   * @returns 是否已生效（归档失败仍是生效）。
   */
  private async deriveApplied(plan: {
    readonly atSeq: number | undefined;
    readonly replay: readonly (readonly MessageContentBlock[])[];
    readonly draft?: string;
  }): Promise<boolean> {
    const derived = await this.mutate(async () => {
      const child = await deriveAndReplay(this.deriveDeps(), {
        sourceId: String(this.sessionId),
        atSeq: plan.atSeq,
        // 撤回那一支恒为空重放：原文只回到输入框。重放它会让子会话里变成「原文 + 改后」两条。
        replay: plan.replay,
      });
      // 落点是**子会话**：先把草稿写到它的草稿位，再切过去。
      if (plan.draft !== undefined) this.setComposerDraft(child.sessionId, plan.draft);
      this.focus(child.sessionId);
      await this.archiveSource();
      return child;
    });
    return derived !== undefined;
  }

  /**
   * 归档源会话：**只报不滚**。子会话已经派生好、也切过去了，报成整体失败会让用户重做一遍
   * （多出孤儿会话）；而没归档这件事用户看得见（列表里源会话还在），所以只留痕。
   */
  private async archiveSource(): Promise<void> {
    try {
      await this.workspace.archiveSession(this.sessionId);
    } catch (error: unknown) {
      this.logger.warn(
        "新会话已派生，但源会话没能归档（列表里它还在）：%s %o",
        String(this.sessionId),
        error,
      );
    }
  }

  // 门控：一次动作在途时不接受第二次（撤回会换掉会话，重试会派生新会话，都不能发两次）。
  private async applied<T>(run: () => Promise<T>): Promise<boolean> {
    return (await this.mutate(run)) !== undefined;
  }

  /**
   * 跑一次动作：在途门控 + 失败吞成 `false`（唯一出口）。
   *
   * 生效后的本地副作用**不在这里**：它要的是动作自己的结果（派生出来的子会话 id），
   * 而 `mutate` 只知道被派生的那个会话 —— 那正是「回填到父会话」的来源。
   * @param run - 动作本身（返回它自己的结果，原样透传给调用方）。
   * @returns 动作的结果；在途或被吞掉的失败给 `undefined`。
   */
  private async mutate<T>(run: () => Promise<T>): Promise<T | undefined> {
    if (this.pending) return undefined;
    this.pending = true;
    try {
      return await run();
    } catch (error: unknown) {
      this.logger.warn("会话编辑失败：%o", error);
      return undefined;
    } finally {
      this.pending = false;
    }
  }

  /**
   * 切到派生出来的子会话：动作的落点在**新**会话（上游 `onBranch` 之后也是这么做的）。
   * @param sessionId - `deriveAndReplay` / `fork` 带出的子会话 id。
   */
  private focus(sessionId: string): void {
    this.workspace.openSession(SessionId(sessionId));
  }

  /**
   * 把草稿写到**目标会话**的草稿位（撤回的落点是派生出来的子会话，不是被派生的那个）。
   *
   * 判据只有一条：目标会话现在**能不能解析**（`sessions.scope`）。
   * - 能：写它的输入面，composer 在就立刻可见；
   * - 不能（刚派生的子会话还没被客户端 retain）：写它的**持久草稿位**，导航把它打开时上游自己读回。
   *
   * 两条都不「拿不到就跳过」—— 静默跳过正是「切过去输入框是空的」那个 bug。
   * @param sessionId - 目标会话（`deriveAndReplay` 带出的子会话 id）。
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
   * 再改 `draft`（`view` / `viewRequest` 因此原样保留）。子会话被导航打开时，上游 `shellFor` 建壳按 id 读回
   * 它（`input/hub.ts` 的 `readConversationDraft`）。
   *
   * 这不是「待办标记」：没有谁欠着清它。子会话的 composer 起来之后自己把它读成当前草稿，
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
      this.logger.warn("草稿交接失败（子会话的持久草稿位写不进去）：%o", error);
    }
  }
}