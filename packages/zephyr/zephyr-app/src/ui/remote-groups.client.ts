// remote 组的**客户端半**：把每个 `@RemoteGroup` 声明的 API 面（`remote.<组>`）挂到 `RemoteClient` 上。
//
// 宿主半在包根 `remote-groups.host.ts`（`registerRemoteGroup` 的执行面）。两半拆开的原因是**面不同**：
// 这一半只读 `RemoteClient`、跑在浏览器里；那一半只读 `RemoteHandlers`、跑在宿主里。
//
// **一个组只在这里挂一次**：谁也不必在自己的 `onInit` 里再调 `$mount`。手写那一步的代价不是多几行——
// 挂载参数（尤其 `package`，上游 registry 的**去重键**）被每个域各抄一份，同一个包的两组抄成同一个包名就撞
// `typert: Remote package "X" is already registered`，dsh 形态里表现为「本页面的插件未能完成同步」。
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import {
  isRecord,
  propertyOf,
  RemoteClient,
  remoteDescriptorsOf,
  remoteGroupBindingOf,
  remoteGroupInstancesOf,
  remoteGroupNameOf,
  type RemoteGroupContribution,
} from "@morlay/zephyr-app/contract";
import type {
  InvocationDescriptor,
  TypertRemoteContribution,
} from "@deepseek-ai/dsh-typert-protocol/types";
import { provide } from "@morlay/zephyr";
import { groupNameOfSubject, remoteNamespaceOf } from "./dynamic-face.ts";
import { RemoteGroupFaces, type RemoteGroupSubject } from "./remote-group-faces.ts";

/**
 * 一份绑定是不是 `$mount` 能吃的（有一张 `descriptors` 表）。
 * @param value - 声明里的 `TypertRemote`，或 `loadTypertRemote()` 的返回值（已剥 `default`）。
 * @returns 是不是绑定。
 */
function isContribution(value: unknown): value is RemoteGroupContribution {
  return isRecord(value) && Array.isArray(value["descriptors"]);
}

/**
 * 惰性通道给回来的可能是**模块**（`() => import("@deepseek-ai/<pkg>/remote")` 的原样产物）：
 * `default` 那一层在这里剥——`$mount` 吃的是它的导出。
 * @param contribution - 声明里 `TypertRemote` 的原值，或 `loadTypertRemote()` 的返回值。
 * @returns 待判的候选。
 */
function mountedFormOf(contribution: unknown): unknown {
  return propertyOf(contribution, "default") ?? contribution;
}

/**
 * 一条描述符是不是上游 `InvocationDescriptor` 的必需形状（`$mount` 要的那几格）。
 *
 * **用判据而不是断言**：我们的 `RemoteDescriptor` 是上游那个接口的子集，运行期两者同形；
 * 断成更窄的类型会把「上游改了字段名」这件事藏起来，判据会让它当场红在装配期。
 * @param value - 候选描述符。
 * @returns 是不是 `InvocationDescriptor`。
 */
function isInvocationDescriptor(value: unknown): value is InvocationDescriptor {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "id") === "string" &&
    typeof Reflect.get(value, "service") === "string" &&
    typeof Reflect.get(value, "namespace") === "string" &&
    typeof Reflect.get(value, "method") === "string" &&
    typeof Reflect.get(value, "invocation") === "object" &&
    Reflect.get(value, "invocation") !== null &&
    Array.isArray(Reflect.get(value, "parameters"))
  );
}

/**
 * 我们的贡献 → 上游 `$mount` 吃的形状。
 *
 * `package`（「这些方法归哪个 npm 包」）：上游产物自带包名；我们自己的组没有上游包，用组名占位——
 * 它只在网关的诊断与去重里被读（一个组一份，见 {@link remoteDescriptorsOf}）。描述符逐条过
 * {@link isInvocationDescriptor}，形状不对当场抛。
 * @param contribution - 我们的组贡献。
 * @param face - 组契约类（取组名做 `package` 兜底）。
 * @returns 上游 `$mount` 的入参。
 * @throws 描述符不是 `InvocationDescriptor` 的形状。
 */
function mountableOf(
  contribution: RemoteGroupContribution,
  face: unknown,
): TypertRemoteContribution {
  if (!contribution.descriptors.every(isInvocationDescriptor))
    throw new Error("[remote] descriptors 不是 InvocationDescriptor 的形状：$mount 只认那一种");
  return {
    package: contribution.package ?? remoteGroupNameOf(face) ?? "",
    descriptors: contribution.descriptors,
  };
}

/**
 * 这一组挂什么：**上游产物优先**（`TypertRemote` 静态那一份，其次 `loadTypertRemote`），
 * 两者都没有就按契约编译那一份（自研组，见 {@link remoteDescriptorsOf}）。
 * @param face - 组实例的构造面。
 * @returns `$mount` 的入参。
 * @throws 声明了绑定，但它不是 `$mount` 能吃的形状。
 */
async function contributionOf(face: unknown): Promise<RemoteGroupContribution> {
  const binding = remoteGroupBindingOf(face);
  const loaded =
    binding?.TypertRemote ??
    (binding?.loadTypertRemote === undefined ? undefined : await binding.loadTypertRemote());
  if (loaded === undefined) return remoteDescriptorsOf(face);
  const contribution = mountedFormOf(loaded);
  if (!isContribution(contribution)) {
    throw new Error(
      `[remote] ${remoteGroupNameOf(face) ?? "(无组名)"} 的 TypertRemote 不是 ` +
        "`{ descriptors: [...] }` 形状：$mount 只能挂这一种（检查 @RemoteGroup 的 TypertRemote / loadTypertRemote）",
    );
  }
  return contribution;
}

/**
 * 客户端半的装载行：把已装配的每个组（宿主实现与 `@RemoteClient()` 的消费形态）挂上 API 面。
 *
 * 它同时是**组面就位读口**（`extends RemoteGroupFaces`）：消费方注入读口并只声明要哪一组，
 * 未就位的统一错误面与等待都在这里；不再各自 `remoteNamespaceOf` + 轮询。
 *
 * `RemoteClient` 是必需注入：装配方没有它时该在装配期响，而不是静默地一个组都不挂。
 */
@Injectable()
export class RemoteGroupsClient extends RemoteGroupFaces implements OnInit, OnDispose {
  //
  // **必需**而不是 optional：`optional` 在 dsh 形态（`remote` 是上游实现、令牌由装配末尾的
  // `adoptNamedServices` 补）下会在 `onInit` 读到 `undefined`，于是整行静默不做事——组一个都不挂，
  // 症状与「忘了装装载行」一样难查。装配方没有 `RemoteClient` 时该响。
  private readonly remote = inject(RemoteClient);

  private readonly disposers: Array<() => Promise<void> | void> = [];

  /** 已挂过的组名：一个 namespace 只挂一份 contribution（上游 registry 按 `package` 查重）。 */
  private readonly mountedNames = new Set<string>();

  /** 订阅服务面变化的退订（见 `onInit`）。 */
  private unsubscribe: (() => unknown) | undefined;

  /** 在飞的一轮挂载（`when` 的等待者等它结束再判）。 */
  private round: Promise<void> | undefined;

  /** 等一轮挂载的等待者（`when` 的兑现）：每次轮次结束（或一个宏任务兜底 / 卸载）时清空。 */
  private waiters: Array<() => void> = [];

  /**
   * 首扫 + 订阅服务面变化：业务行的实例可能晚于本行出现（本行只 optional 依赖 `RemoteClient`，
   * 拓扑排序排不到业务行后面），dsh 形态里更是每个 bundle 各自装配、共用宿主 ctx。
   * @param ctx - 本行的 ctx（`remoteGroupInstancesOf` 读它的根）。
   */
  async onInit(ctx: Context): Promise<void> {
    const remote = this.remote;
    await this.runRound(ctx, remote);
    // **与宿主半同一个事实来源**：上游 gateway 也靠 `internal/service` 失效它的 SRC 缓存
    // （`dsh-api-gateway/src/index.ts:252-254`），补挂与它不会分叉。
    this.unsubscribe = ctx.on("internal/service", () => {
      void this.runRound(ctx, remote).catch((error: unknown) => {
        console.error("[remote] 补挂晚出现的 remote 组失败：", error);
      });
    });
  }

  /**
   * 已就位的组面（同步读）：装载行成功挂过这一组、且 `remote.<组>` 那一面读得出来。
   * @param group - 契约类或组名。
   * @returns 方法表；未就位 `undefined`。
   */
  faceOf(group: RemoteGroupSubject): Record<string, unknown> | undefined {
    const name = groupNameOfSubject(group);
    if (!this.mountedNames.has(name)) return undefined;
    return remoteNamespaceOf(this.remote, name);
  }

  /**
   * 等这一组就位：已就位即刻兑现；否则等一轮挂载完成（没有后续轮次时一个宏任务后兑现）。
   *
   * **不是轮询**：挂载轮次由装载行驱动（`internal/service` 补挂），轮次结束就兑现等待者；
   * 装配里没有这一组时最多等一次宏任务让出，消费方随即拿到统一错误面或走降级。
   * @param group - 契约类或组名。
   * @returns 就位（或本轮挂载结束）时兑现。
   */
  when(group: RemoteGroupSubject): Promise<void> {
    if (this.faceOf(group) !== undefined) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let settled = false;
      const settle = (): void => {
        if (settled) return;
        settled = true;
        this.waiters = this.waiters.filter((waiter) => waiter !== settle);
        resolve();
      };
      this.waiters.push(settle);
      setTimeout(() => {
        if (settled) return;
        if (this.round !== undefined) {
          void this.round.finally(settle);
          return;
        }
        settle();
      }, 0);
    });
  }

  async onDispose(): Promise<void> {
    // 等待者在卸载时兑现（调用方随即读不到面、判缺），不挂在未兑现的 promise 上。
    this.flushWaiters();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.mountedNames.clear();
    for (const dispose of [...this.disposers].toReversed()) await dispose();
    this.disposers.length = 0;
  }

  /**
   * 挂上这一轮里新出现的组。判据是「这个**组名**挂过没有」：`$mount` 对同一 namespace 再来一份会撞。
   * @param ctx - 读组实例的根 ctx。
   * @param remote - 挂载目标（上游或本仓的实现，两处同形）。
   */
  /**
   * 跑一轮挂载并登记为「在飞」：`when` 的等待者等这一轮结束；结束即兑现所有等待者。
   * @param ctx - 读组实例的根 ctx。
   * @param remote - 挂载目标。
   * @returns 这一轮结束。
   */
  private runRound(ctx: Context, remote: RemoteClient): Promise<void> {
    const round = this.mountNew(ctx, remote).finally(() => {
      if (this.round === round) this.round = undefined;
      this.flushWaiters();
    });
    this.round = round;
    return round;
  }

  /** 兑现全部等待者（轮次结束 / 卸载）。 */
  private flushWaiters(): void {
    // `settle` 会重赋 `this.waiters`（filter 出新数组），不改旧数组：直接遍历安全。
    for (const waiter of this.waiters) waiter();
  }

  private async mountNew(ctx: Context, remote: RemoteClient): Promise<void> {
    for (const instance of remoteGroupInstancesOf(ctx)) {
      const face = propertyOf(instance, "constructor");
      const name = remoteGroupNameOf(face);
      if (name === undefined || this.mountedNames.has(name)) continue;
      // **占位在 `await` 之前**：`internal/service` 每来一个服务就触发一次补扫，几次补扫会同时在飞；
      // 等 `contributionOf`（可能异步加载上游产物）回来再占位，两次补扫就都挂、第二次撞上游的
      // `client api: direct method <组>/<方法> is already mounted`（真机页面实测）。
      this.mountedNames.add(name);
      try {
        const contribution = await contributionOf(face);
        this.disposers.push(await remote.$mount(mountableOf(contribution, face)));
      } catch (error) {
        this.mountedNames.delete(name);
        throw error;
      }
    }
  }
}

/** 客户端半的装配入口（浏览器链里装它）。 */
export const provideClientRemoteGroups = provide([RemoteGroupsClient]);
