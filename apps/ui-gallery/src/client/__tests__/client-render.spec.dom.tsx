// 判据：画廊清单装配后**真渲染 root** 能出陈列页，不抛 `SlotAssemblyError`（`session-maybe` 缺 adapter）。
//
// 为什么必须有这条：`client-boot.spec.dom.ts` 只判「装得起来 / 能卸载」，没有真渲染 root——
// 上游 `renderRoot` 无条件包 `<ScopeProvider scope="session-maybe">`，缺 `session` adapter 时
// 浏览器里才炸（`SlotAssemblyError: scope 'session-maybe' rendered without an installed adapter`），
// 装配测试全绿也拦不住。这里照着 `zephyr-ui/src/ui/__tests__/render.smoke.spec.dom.ts` 的路径：
// 装配 → `UiRendererClient.mount(#root)` → 等 `[data-role="gallery-page"]` 出现。
//
// 本 app **不装任何 `session` scope 行**（不装会话域，也不装测试夹具行）：能过靠的是机制层的 host 读口
// 兜底（`SlotRendererInstaller` 的包装渲染器，见 `zephyr-ui/src/ui/slots.provide.ts`）。
import { vi } from "vitest";
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { SlotsClient as Slots, UiRendererClient } from "@morlay/zephyr-ui/contract";
import { galleryClientProviders } from "../client.provide.ts";

/**
 * 装一份清单并挂载到 `#root`，跑完 `onInit` 后返回卸载面。
 * @param providers - 要装的清单。
 * @returns app、已挂载的容器与卸载函数。
 */
async function mountGallery(
  providers: Parameters<typeof bootstrapApplication>[0]["providers"],
): Promise<{
  readonly app: Awaited<ReturnType<typeof bootstrapApplication>>;
  readonly container: HTMLElement;
  readonly unmount: () => void;
}> {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById("root");
  if (container === null) throw new Error("缺 #root 挂载点");
  const app = await bootstrapApplication({ providers, timeoutMs: 60_000 });
  const unmount = app.get(UiRendererClient).mount(container);
  return { app, container, unmount };
}

describe("画廊清单真渲染（session-maybe scope 兜底）", () => {
  test("装配后渲染 root 出陈列页：不抛 SlotAssemblyError", async () => {
    const { app, container, unmount } = await mountGallery(galleryClientProviders());
    try {
      // root 位置有登记（布局行的壳）：渲染的前提，不是断言的主体。
      expect(app.get(Slots).entries("root").length).toBeGreaterThan(0);
      // React 的 createRoot 异步提交：**等条件**而不是等时间。
      await vi.waitFor(
        () => {
          expect(container.querySelector('[data-role="gallery-page"]')).toBeTruthy();
        },
        { timeout: 20_000, interval: 20 },
      );
      // 陈列页真的渲染出来了（主题工具侧栏也在）。
      expect(container.querySelector('[data-role="gallery-theming"]')).toBeTruthy();
    } finally {
      // 先收 React 树再卸行（行先卸会把 root entry 撤掉，仍挂着的树重渲染会抛）。
      unmount();
      await app.dispose();
    }
  }, 60_000);
});
