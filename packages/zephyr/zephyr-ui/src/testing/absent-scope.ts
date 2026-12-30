// **最小装配**用的显式测试夹具（`session` 的空 adapter 行）。
//
// 生产装配不需要它：机制层已经兜底（`SlotRendererInstaller` 的包装渲染器在 `host.scope('session-maybe')`
// 缺 adapter 时返回空投影，见 `../ui/absent-scope.ts`）。这一行留给测试显式控制「`session` 有/没有
// adapter」的场景（例如 `slot-scope-swap` 要自己装真 adapter 时就不能装它）。
//
// 空绑定的**唯一实现**在 ui 面（`absentScopeAdapter`），这里只做夹具行与转出，不另写一份。
import { inject, Injectable, provide, type Context, type OnInit } from "@morlay/zephyr";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import { absentScopeAdapter } from "../ui/absent-scope.ts";

export { absentScopeAdapter };

/** 显式夹具：给 `session` 装空的 adapter（测试要「没有会话、但有 adapter」时用）。 */
@Injectable()
export class AbsentScope implements OnInit {
  private readonly slots = inject(Slots);

  onInit(ctx: Context): void {
    ctx.effect(() => {
      this.slots.installScope("session", absentScopeAdapter());
    });
  }
}

/**
 * 测试夹具的一行：给 `session` 装空的 adapter。
 *
 * 生产装配不需要它（机制层兜底）；它与真 adapter 不能同装（上游 `installScope` 撞 already has an adapter）。
 * @returns provider 清单。
 */
export const provideAbsentScope = provide([AbsentScope]);
