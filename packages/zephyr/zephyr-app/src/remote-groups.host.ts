// remote 组的**宿主半**：把每个 `@RemoteGroup` 声明的执行面（`<组>/<方法>`）登记进 `RemoteHandlers`。
//
// 客户端半在 `ui/remote-groups.client.ts`（那是 `$mount` 的 API 面）。两半拆开的原因是**面不同**：
// 宿主半只读 `RemoteHandlers`、不认浏览器；客户端半只读 `RemoteClient`、不认 `RemoteHandlers`。
// 合在一行时宿主装配会注入一个自己永远用不到的客户端契约，浏览器装配反之——那是靠 optional 糊过去的。
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import { RemoteHandlers } from "@morlay/zephyr-app/contract";
import { remoteGroupHostsOf } from "@morlay/zephyr-app/contract";
import { registerRemoteGroup } from "./register.ts";

/**
 * 宿主半的装载行：遍历已装配的 `@RemoteGroup` 实例，逐个登记执行面。
 *
 * `RemoteHandlers` 是 optional：这份装配不消费 remote 组（精简栈）时不做事、也不报错——那是装配方的事实。
 */
@Injectable()
export class RemoteGroupsHost implements OnInit, OnDispose {
  private readonly handlers = inject.optional(RemoteHandlers);

  private readonly disposers: Array<() => Promise<void> | void> = [];

  /**
   * 逐个宿主实例登记执行面。
   * @param ctx - 本行的 ctx（`remoteGroupHostsOf` 读它的根）。
   */
  onInit(ctx: Context): void {
    const handlers = this.handlers;
    if (handlers === undefined) return;
    for (const instance of remoteGroupHostsOf(ctx)) {
      this.disposers.push(registerRemoteGroup(handlers, instance));
    }
  }

  async onDispose(): Promise<void> {
    for (const dispose of [...this.disposers].toReversed()) await dispose();
    this.disposers.length = 0;
  }
}
