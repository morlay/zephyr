// 右侧栏的**本层扩展面**（框架层红线④的方向②）：上游控制器面上没有这三个成员，所以它们独立成一个
// 不带上游名的 `@Injectable`（派生名 `zephyr-sidebar-right-surfaces`），由 `sidebar-right.service.ts` 的适配行
// `SidebarRightSurfacesDefault` 桥接同一份控制器实例。
//
// 为什么不挂在投影契约上：投影那一半（上游 `sidebarRight` 控制器）是**生成物**
//（`src/contract/sidebar-right.contract.client.ts`），一个成员都不许加。加了的后果不是编译错：dsh 形态下
// `inject(SidebarRight)` 拿到的是上游控制器实例，这三个成员在那里是 `undefined`，而类型上看不出来。
//
// 三个成员的出处（都是**我们要的**，上游控制器面里没有）：
// - `surfaceOf`：按会话懒建 surface 并交给控制器 `adopt`（容器要给 `rightbar.session` 声明 `store`，
//   而那份实例必须是控制器 adopt 过的那一份）；
// - `measureRoom` / `reportAutoFullscreen`：上游座位的两个回调（座位测完把结论写回控制器）。
//
// ⚠️ **dsh 形态下本契约不存在**（那一形态装的是上游右栏行）。消费方只在本层自己的装配里注入它。
import type { SidebarRightSurfaceStore } from "@deepseek-ai/dsh-client-ui-sidebar-right/src/client/service.ts";
import { Injectable } from "@morlay/zephyr";
// 契约归属：本仓自造 —— 上游没有这个服务面（是另立的能力，不是投影）；出处见 ./index.ts 的对应那一条。

/** 右侧栏控制器的**本层扩展面**（上游控制器面上没有这三个成员）。 */
@Injectable()
export abstract class SidebarRightSurfaces {
  /**
   * 某个会话的 surface（控制器 adopt 的那一份 store；第一次要就建出来并 adopt）。
   * @param sessionId - 会话 id。
   * @returns 该会话的 store 实例。
   */
  abstract surfaceOf(sessionId: string): SidebarRightSurfaceStore | undefined;

  /**
   * 记下某个会话「停靠区够不够分栏」（上游 `createSidebarRightController` 返回的 `measure`）。
   *
   * 消费方是座位注入面的 `measureRoom`：上游座位测完调它，控制器据此让「分栏」在该禁用时不生效。
   * 不转发的话 `canSplitPane` 把「没测量过」当 `true`——窄栏时按钮可点、点了静默不生效。
   * @param sessionId - 会话 id。
   * @param canSplitPane - 该会话的判据：某个停靠 pane 放不放得下两格。
   */
  abstract measureRoom(sessionId: string, canSplitPane: (paneId: string) => boolean): void;

  /**
   * 上报「视口窄到会自动全屏」（座位注入面的 `reportAutoFullscreen`）。
   *
   * 控制器真的读它：`toggleFullscreen` 用它判当前是不是已经全屏（上游 `service.ts:777` 的
   * `this.host.autoFullscreen()`）。不写它，那个判定永远按 `false` 走。
   * @param value - 座位这一帧算出来的自动全屏结论。
   */
  abstract reportAutoFullscreen(value: boolean): void;
}
