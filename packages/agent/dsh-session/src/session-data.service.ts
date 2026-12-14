// 会话数据面（`ctx.sessionData`）：上游 0.2.3 把「造会话」拆出来的那一格。
//
// 契约是生成物 `SessionData`（键 `sessionData`）；实现是上游 `session-data-persisted` 的插件类
// （`AgentLoopService` 的 `static inject` 里就有这个键，缺它整条循环装不起来）。
import SessionDataService from "@deepseek-ai/dsh-session-data-persisted";
import {
  ReadonlyArraySessionData,
  SessionDataService as UpstreamSessionDataService,
} from "@deepseek-ai/dsh-session-data";
import type {
  ReadonlySessionData,
  SessionData as SessionDataUpstream,
  SessionDataCreateOptions,
  SessionDataReadOptions,
  SessionDataWriteOptions,
} from "@deepseek-ai/dsh-session-data";
import type { SessionId, SessionHeader } from "@deepseek-ai/dsh-session/types";
import { CordisContext, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SessionData } from "@morlay/dsh-session/contract";

@Injectable()
export class SessionDataDefault extends fromCordis(SessionData, SessionDataService) {
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx);
  }
}

/**
 * 数据面构造（`ArraySessionData` / `ReadonlyPersistedSessionData`）要绑的那格服务。
 *
 * 上游 0.2.3-alpha.4 起数据全程绑定「创建它的那一份 `sessionData` 服务」（`getState` / `getStates`
 * 走它，`fork` 也经它的 `create`），构造的第二参就是它。
 */
export type SessionDataBinding = ConstructorParameters<typeof ReadonlyArraySessionData>[1];

/**
 * 契约面 `sessionData` 的值 → 数据面构造要绑的服务。
 *
 * 契约只写调用方用到的方法表；运行期那份值是上游 `SessionDataService` 实例（`fromCordis` 适配行
 * 发布的就是上游实例）。上游按类收参、两个类又不结构相等（私有字段），所以在装配边界判一次
 * 运行期身份再交出去——不猜、也不断言。
 * @param service - `ctx.sessionData` 的值（契约 `SessionData`）。
 * @returns 同一个实例，按数据面构造要的型。
 * @throws 值不是上游数据面服务实例（装配给的不是 `sessionData` 那一行）。
 */
export function sessionDataBindingOf(service: SessionData): SessionDataBinding {
  if (service instanceof UpstreamSessionDataService) return service;
  throw new TypeError(
    "[dsh-session] 契约 sessionData 的值不是上游 SessionDataService 实例：数据面不能绑它",
  );
}

/**
 * 分离会话（`detachedSessionOf` 那条路）要绑的数据面服务：不 serve 状态、不建不读存储。
 *
 * 为什么需要一格「什么都不 serve」的：分离会话的数据是从**已读日志**折出来的，没有哪一份服务的
 * 登记与之对应。绑已挂载的那份时按它算（`sessionDataBindingOf`）——投影折叠读的正是它的 State Map；
 * 没有已挂载的那份时（只做回放校验、不读投影），绑这一格：`getState` / `getStates` 与
 * 「没装 `sessionData` 那一行」同义（都没有登记），`create` / `open` 直接拒绝。
 * @returns 一格新的数据面服务（它带来的那份 ctx 随它一起结束）。
 */
export function detachedSessionDataBinding(): SessionDataBinding {
  return new DetachedSessionDataService(upstreamContextOf(new CordisContext()));
}

/**
 * 新造的 cordis ctx → 上游数据面收的那型 ctx。
 *
 * `new CordisContext()` 的实例类型来自 `vendor/**` 里那一份**没被上游 declare module 增强**的声明，
 * 而 `@morlay/zephyr` 的 `Context` 就是增强之后那面（框架层是 cordis 的唯一承载者）。运行期两者同一个类：
 * 判一次 cordis 的读面（`get` / `provide` / `effect`）再交出去——与 `./testing/context.ts` 同一个手法。
 * @param value - `new CordisContext()` 的结果。
 * @returns 同一个对象，按本仓 `Context` 看。
 * @throws 它缺 cordis 的那三个口（cordis 换版了）。
 */
function upstreamContextOf(value: object): Context {
  if (!isCordisContextLike(value)) {
    throw new TypeError("[dsh-session] 新造的 cordis ctx 缺 get / provide / effect");
  }
  return value;
}

/**
 * 判据：值能当 cordis ctx 用。
 * @param value - 候选值。
 * @returns 能不能当 `Context` 看。
 */
function isCordisContextLike(value: object): value is Context {
  return ["get", "provide", "effect"].every(
    (name) => typeof Reflect.get(value, name) === "function",
  );
}

/** 分离会话绑定的数据面服务：见 {@link detachedSessionDataBinding}。 */
class DetachedSessionDataService extends UpstreamSessionDataService {
  protected override createData(
    header: SessionHeader,
    _options: SessionDataCreateOptions,
  ): Promise<SessionDataUpstream> {
    return Promise.reject(
      new Error(`[dsh-session] 分离会话的数据面不造会话（${String(header.id)}）`),
    );
  }

  override open(id: SessionId, options: SessionDataWriteOptions): Promise<SessionDataUpstream>;
  override open(id: SessionId, options: SessionDataReadOptions): Promise<ReadonlySessionData>;
  override open(
    id: SessionId,
    _options: SessionDataWriteOptions | SessionDataReadOptions,
  ): Promise<ReadonlySessionData> {
    return Promise.reject(new Error(`[dsh-session] 分离会话的数据面不打开存储（${String(id)}）`));
  }
}
