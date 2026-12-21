// 浏览器侧的连接面（本仓自研实现，不跑上游 `client-connection` 的 `apply`）。
//
// 契约归属：待生成 —— 生成器缺的那一步是「读 `apply` 里的 `ctx.provide('connection', handle)`」：
// 上游浏览器行在 `client/index.ts:337` 用 `ctx.provide('connection', handle)` 发布这一面，清单的
// `contextServices.client` 里是空的（`@deepseek-ai/dsh-client-connection` 只有 host 侧 `connection`），
// 于是生成器看不到它。补 `facts`/`project` 去读 `provide` 的字面名（连同它指向的 `ConnectionHandle`
// 类型）之后，本文件由生成物替代。
// 销账条件：生成器产出 `connection.contract.client.ts`，`ClientConnectionDefault` 按它实现，本文件删除。
//
// 上游浏览器半的 `apply` 把传输、认证与全局钩子缠在一起，且它注册的服务名与宿主同名（`connection`）——
// 同一份契约面装不下两个进程的角色，所以这里单独一个契约：`client-connection`。
import type { ConnectionHandle } from "@deepseek-ai/dsh-client-connection/src/client/index.ts";
import { Injectable } from "@morlay/zephyr";
import type { AssertCoveredStrict, AssertTrue } from "./coverage.ts";

/** 连接世代（上游 `ConnectionGeneration`）：`id` 递增，`host` 是当前连接的主机信息。 */
export type ConnectionGeneration = ConnectionHandle["generation"] extends {
  getSnapshot(): (infer Generation) | undefined;
}
  ? Generation
  : never;

/**
 * 本契约的面：**逐条取上游 `ConnectionHandle` 的成员类型**，不手抄。
 *
 * 手抄的代价已经付过一次：`rpc` 曾写成 `{ open?: … }`（上游那一位是**流**载体，浏览器传输本就省略它），
 * 而真正被上游组件调的 `call` 根本不在面里 —— 真机 `connection.rpc.call is not a function`。
 * 现在每个成员都是 `ConnectionHandle[...]`，末尾的双向守卫负责「少一条 / 多一条」当场变红。
 */
interface ClientConnectionFace {
  readonly interactions: ConnectionHandle["interactions"];
  /**
   * 连接世代：**恒有值**（未连接给 `{ id: 0, host: { home: origin } }`），比上游的 `| undefined` 窄。
   *
   * 窄得有据：消费方（上游 `ClientRemoteService.$host`、`ui-workspace`）无条件 `getSnapshot().host.home`，
   * 给 `undefined` 就是渲染期直接炸。守卫的方向②把这处窄化显式列进 Omit（见文件末）。
   */
  readonly generation: {
    getSnapshot(): ConnectionGeneration;
    subscribe(fn: () => void): () => void;
  };
  readonly isLoopback: ConnectionHandle["isLoopback"];
  /** 建一条 socket。**这条缝同时是换代的一个来源**：`open` 事件里铸一代并广播 `connection/reset`。 */
  readonly openWebSocket: ConnectionHandle["openWebSocket"];
  /** 逻辑 RPC 通道：`call` 是上游组件用的那一位（`open` 是流载体，浏览器传输省略它）。 */
  readonly rpc: ConnectionHandle["rpc"];
  /** 连接恢复状态：设置页读它渲染「重连」入口。 */
  readonly state: ConnectionHandle["state"];
  /** 立刻重连（没有长连接时可空实现）。 */
  reconnect(): void;
  /**
   * 登记「谁来报告换代」（上游 `registerGenerationSource`）。
   *
   * 我们这一形态的换代本来由自己的 socket 铸（见 `openWebSocket`），所以它是**面在、但不是我们的驱动源**：
   * 上游组件（若装进来）调它时，登记的函数会被真的跑起来，它 `ready(host)` 一次我们就铸一代。
   */
  readonly registerGenerationSource: ConnectionHandle["registerGenerationSource"];
  readonly start: ConnectionHandle["start"];
}

// **不占上游名 `connection`**：那一格归宿主面（生成物 `contract/connection.contract.ts`，上游
// `HostConnectionService` 在构造里就 `super(ctx, 'connection')`）。两侧装进同一个 ctx 时同名只能有一个
// （`reflect.ts:325-327`），而本仓有多处「宿主面 + 浏览器面同 app」的装配（上传 / 会话端点的全链路 spec）。
//
// 上游浏览器行（`ui-workspace` / `ClientRemoteService`）按 `ctx.connection` 严格读这一面：真实浏览器进程里
// 那个名字没人占，就由实现行 `ClientConnectionDefault.onInit` 按上游名发布一次；混合装配里让位给已在场的那一面
// （见[依赖必须显式声明](../../../../.agents/standards/HOW_TO_DECLARE_DEPS.md)的例外清单第 8 条）。
@Injectable()
export abstract class ClientConnection {
  abstract readonly interactions: ClientConnectionFace["interactions"];

  abstract readonly generation: ClientConnectionFace["generation"];

  abstract readonly isLoopback: ClientConnectionFace["isLoopback"];

  abstract readonly openWebSocket: ClientConnectionFace["openWebSocket"];

  /** 连接恢复状态（`ui-settings-general` 的设置页要读它显示"重连"）。 */
  abstract readonly state: ClientConnectionFace["state"];

  /** 立刻重连（重置退避并替换当前尝试）。 */
  abstract reconnect(): void;

  /** 登记「谁来报告换代」（本形态的换代仍由自己的 socket 铸，见面上那条注释）。 */
  abstract registerGenerationSource: ClientConnectionFace["registerGenerationSource"];

  abstract readonly rpc: ClientConnectionFace["rpc"];

  abstract readonly start: ClientConnectionFace["start"];
}

/** 方向①（上游有、我们缺）：上游浏览器半的 `connection` 面有而契约没列的成员。 */
export type ClientConnectionCovered = AssertTrue<
  AssertCoveredStrict<ConnectionHandle, ClientConnection>
>;

/** 方向②（我们多、上游没有）：契约多出来的成员。 */
/**
 * 方向②的显式窄化：`generation` 的 `getSnapshot()` 我们**保证有值**（见面上那条注释），
 * 上游允许 `| undefined`。窄化是为了让无条件的 `host.home` 读法不崩，不是漏抄。
 */
type ClientConnectionNarrowed = "generation";

/** 方向②（我们多、上游没有）：显式窄化见 {@link ClientConnectionNarrowed}，其余成员一个不许多。 */
export type ClientConnectionNoExtra = AssertTrue<
  AssertCoveredStrict<Omit<ClientConnection, ClientConnectionNarrowed>, ConnectionHandle>
>;

/**
 * 与本地面 {@link ClientConnectionFace} 的双向对齐：**不用 `implements`**。
 *
 * 搬进 `src/contract/` 之后 `implements` 被 `zephyr-faces/no-implements-upstream` 禁（它只查「我们有没有
 * 上游要求的成员」，看不见多出来的那一行）。这里的守卫与 {@link AssertCoveredStrict} 同一个关系，双向都判。
 */
export type ClientConnectionFaceCovered = AssertTrue<
  AssertCoveredStrict<ClientConnectionFace, ClientConnection>
>;
