// 渲染器行：契约面是上游 `UiRenderer` 实例（`uiRenderer` 服务）——`mount` 与文档级标准 props 都归它，
// 不在本层重抄（上游 `UiRenderer.mount` 里自己 `slots.provideRoot` 文档 props 并挂 React 根）。
//
// 上游 `ui-renderer/client` 的 `apply` 有两半：建 `SlotRegistry` + 装渲染器，以及建 `UiRenderer` 并发布
// `uiRenderer`。第一半在本仓由 `SlotsDefault`（`SlotsRegistry` 接管）与 `SlotRendererInstaller` 承担，
// 所以这里只装第二半（`UiRendererPlugin`）。
//
// `UiRenderer.mount` 还会读 `ctx.modules`（文档级模块样式加载器）：本仓装配没有上游的模块表，给一个空实现。
import { UiRenderer } from "@deepseek-ai/dsh-client-ui-renderer/src/client/renderer.ts";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SlotsClient as Slots, UiRendererClient } from "@morlay/zephyr-ui/contract";

/** 空模块加载器：本仓没有 dsh 的模块表（`UiRenderer.mount` 只读这三格）。 */
const emptyClientModules = {
  subscribeModules: (_listener: () => void) => () => {},
  activeRecords: (): readonly unknown[] => [],
  resolveAsset: (reference: string) => reference,
};

/** 上游 `ui-renderer` 插件只装 renderer 那半（slots 由 `SlotsDefault` 接管）。 */
const UiRendererPlugin = {
  name: "ui-renderer",
  apply(ctx: Context): void {
    const renderer = new UiRenderer(ctx);
    ctx.effect(
      () => () => {
        renderer.dispose();
      },
      "ui-renderer: lifetime",
    );
    ctx.provide("uiRenderer", renderer);
  },
};

/** 渲染器行：上游 `UiRenderer` 的接管（契约面取它发布的 `uiRenderer` 服务）。 */
@Injectable()
export class UiRendererDefault extends fromCordis(UiRendererClient, UiRendererPlugin) {
  private readonly slots = inject(Slots);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { slots: this.slots, modules: emptyClientModules });
  }
}
