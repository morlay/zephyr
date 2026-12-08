// remote 组的**客户端半**：把每个 `@RemoteGroup` 声明的 API 面（`remote.<组>`）挂到 `RemoteClient` 上。
//
// 宿主半在包根 `remote-groups.host.ts`（`registerRemoteGroup` 的执行面）。两半拆开的原因是**面不同**：
// 这一半只读 `RemoteClient`、跑在浏览器里；那一半只读 `RemoteHandlers`、跑在宿主里。
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import {
  isRecord,
  propertyOf,
  RemoteClient,
  remoteGroupBindingOf,
  remoteGroupNameOf,
  type RemoteGroupContribution,
} from "@morlay/zephyr-app/contract";
import type { InvocationDescriptor, TypertRemoteContribution } from "@deepseek-ai/dsh-typert-protocol/types";
import { remoteGroupHostsOf } from "@morlay/zephyr-app/contract";
import { provide } from "@morlay/zephyr";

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
    typeof value === "object" && value !== null &&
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
 * `package`（「这些方法归哪个 npm 包」）：我们自己的组没有上游包，用组名占位——它只在网关的
 * 诊断与去重里被读。描述符逐条过 {@link isInvocationDescriptor}，形状不对当场抛。
 * @param contribution - 我们的组贡献。
 * @param constructorFace - 组契约类（取组名做 `package` 兜底）。
 * @returns 上游 `$mount` 的入参。
 * @throws 描述符不是 `InvocationDescriptor` 的形状。
 */
function mountableOf(
  contribution: RemoteGroupContribution,
  constructorFace: unknown,
): TypertRemoteContribution {
  if (!contribution.descriptors.every(isInvocationDescriptor))
    throw new Error("[remote] descriptors 不是 InvocationDescriptor 的形状：$mount 只认那一种");
  return {
    package: contribution.package ?? remoteGroupNameOf(constructorFace) ?? "",
    descriptors: contribution.descriptors,
  };
}

/**
 * 客户端半的装载行：遍历已装配的 `@RemoteGroup` 实例，逐个把 API 面 `$mount` 上去。
 *
 * `RemoteClient` 是 optional：宿主装配里没有它，那时这一行不做事。
 */
@Injectable()
export class RemoteGroupsClient implements OnInit, OnDispose {
  private readonly remote = inject.optional(RemoteClient);

  private readonly disposers: Array<() => Promise<void> | void> = [];

  /**
   * 逐个宿主实例挂 API 面。
   * @param ctx - 本行的 ctx（`remoteGroupHostsOf` 读它的根）。
   * @throws 声明了 `TypertRemote`，但它不是 `$mount` 能吃的形状。
   */
  async onInit(ctx: Context): Promise<void> {
    const remote = this.remote;
    if (remote === undefined) return;
    for (const instance of remoteGroupHostsOf(ctx)) {
      const binding = remoteGroupBindingOf(propertyOf(instance, "constructor"));
      // 没声明绑定：这一组只做执行面（API 面由该域自己的行负责，或它本来就没有上游工作面）。
      if (binding === undefined) continue;
      // 两个都给时**以 `TypertRemote` 为准**：静态引用是显性的那一份，惰性通道只在没给静态时才走。
      const loaded =
        binding.TypertRemote ??
        (binding.loadTypertRemote === undefined ? undefined : await binding.loadTypertRemote());
      if (loaded === undefined) continue;
      const contribution = mountedFormOf(loaded);
      if (!isContribution(contribution)) {
        throw new Error(
          `[remote] ${remoteGroupNameOf(instance.constructor) ?? "(无组名)"} 的 TypertRemote 不是 ` +
            "`{ descriptors: [...] }` 形状：$mount 只能挂这一种（检查 @RemoteGroup 的 TypertRemote / loadTypertRemote）",
        );
      }
      this.disposers.push(await remote.$mount(mountableOf(contribution, instance.constructor)));
    }
  }

  async onDispose(): Promise<void> {
    for (const dispose of [...this.disposers].toReversed()) await dispose();
    this.disposers.length = 0;
  }
}

/** 客户端半的装配入口（浏览器链里装它）。 */
export const provideClientRemoteGroups = provide([RemoteGroupsClient]);
