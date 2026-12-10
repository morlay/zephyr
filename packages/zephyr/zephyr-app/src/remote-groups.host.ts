// remote 组的**宿主半**：把每个 `@RemoteGroup` 声明的执行面（`<组>/<方法>`）登记进 `RemoteHandlers`。
//
// 客户端半在 `ui/remote-groups.client.ts`（那是 `$mount` 的 API 面）。两半拆开的原因是**面不同**：
// 宿主半只读 `RemoteHandlers`、不认浏览器；客户端半只读 `RemoteClient`、不认 `RemoteHandlers`。
// 合在一行时宿主装配会注入一个自己永远用不到的客户端契约，浏览器装配反之——那是靠 optional 糊过去的。
//
// **它原本是一次性扫描器，那是个会静默 404 的坑**：dsh 形态里每个 bundle 各自 `bootstrapApplication`
// 并共用宿主 ctx，而 `provideRemoteGroups()` 的服务名固定——宿主 ctx 上已发布的服务会让后来的那次装配
// **整行跳过**（`bootstrap.ts` 的 `hosted()`）。于是只有**先装的那个 bundle** 拥有它，后装 bundle 的
// `@RemoteGroup` 实例永远没人登记：端点挂着、`typertRemote` 标记没有、上游 `collectSrcClaims` 收不到，
// 表现就是一组 RPC 全部 `not found`（`sessionMode/*` 那次 404 的根因）。所以现在它会跟着**服务面变化**重扫。
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import { RemoteHandlers } from "@morlay/zephyr-app/contract";
import { remoteGroupHostsOf } from "@morlay/zephyr-app/contract";
import { registerRemoteGroup } from "./register.ts";

/**
 * 宿主半的装载行：把已装配的 `@RemoteGroup` 实例逐个登记进 `RemoteHandlers`，并在服务面变化后补扫。
 *
 * `RemoteHandlers` 是 optional：这份装配不消费 remote 组（精简栈）时不做事、也不报错——那是装配方的事实。
 */
@Injectable()
export class RemoteGroupsHost implements OnInit, OnDispose {
  private readonly handlers = inject.optional(RemoteHandlers);

  private readonly disposers: Array<() => Promise<void> | void> = [];

  // 已登记的宿主实例：重扫的判据是「这个实例登记过没有」，不是「这个 endpoint 存不存在」——
  // `registerRemoteGroup` 对同一 endpoint 会抛（`一个 endpoint 只能有一个实现`），不能靠 catch 当"已登记"。
  private readonly registered = new Set<object>();

  private unsubscribe: (() => unknown) | undefined;

  /**
   * 首扫 + 订阅服务面变化（新 bundle 的端点是晚出现的）。
   * @param ctx - 本行的 ctx（`remoteGroupHostsOf` 读它的根）。
   */
  onInit(ctx: Context): void {
    const handlers = this.handlers;
    if (handlers === undefined) return;
    this.registerNew(ctx, handlers);
    // **与上游 gateway 同一个事实来源**：它靠 `internal/service` 失效 `srcClaims` 缓存
    // （`dsh-api-gateway/src/index.ts:252-254`），我们靠同一个事件补登记——两边不会分叉。
    this.unsubscribe = ctx.on("internal/service", () => {
      this.registerNew(ctx, handlers);
    });
  }

  async onDispose(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.registered.clear();
    for (const dispose of [...this.disposers].toReversed()) await dispose();
    this.disposers.length = 0;
  }

  // 只登记**这次新出现**的实例：老实例已经登记过，重跑只会给 `RemoteHandlers` 制造重复尝试。
  private registerNew(ctx: Context, handlers: RemoteHandlers): void {
    for (const instance of remoteGroupHostsOf(ctx)) {
      if (this.registered.has(instance)) continue;
      this.registered.add(instance);
      this.disposers.push(registerRemoteGroup(handlers, instance));
    }
  }
}
