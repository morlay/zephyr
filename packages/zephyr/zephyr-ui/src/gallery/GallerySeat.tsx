// 陈列页的座位：`main` 位置的默认格（`conversation`）。
//
// gallery 没有会话，`main` 位置默认展示的就是 `conversation` 这一格（`Frame` 的 `entryKey: panelId ?? "conversation"`），
// 所以陈列页直接坐这一格，不改布局壳、不新增位置。
//
// 主题服务用 `inject(ThemeClient)` 取（`@Injectable` 类的字段登记，`onInit` 之后是真实例）：
// 渲染时读 `this.theme` 再经 props 传给 React 组件，不自造全局。
import { inject } from "@morlay/zephyr";
import type { ReactNode } from "react";
import { Seat, SlotSeat, ThemeClient, type SlotSeatProps } from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/slots";
import { GalleryPage } from "./GalleryPage.tsx";

/** 陈列页的座位。 */
@Seat(MainSlot, { entry: { entry: "conversation" } })
export class GalleryPageSeat extends SlotSeat<typeof MainSlot> {
  private readonly theme = inject(ThemeClient);

  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return <GalleryPage theme={this.theme} />;
  }
}
