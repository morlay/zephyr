// 右栏 tab 的**两段式注册**判据：类型（本文件）与正文（视图）分开，缺任何一段都不报错——
// 「guide 里没入口」与「打开后空白」是两种完全不同的故障，排查时最容易只看一段。
// 另见本文件第二条：注册的生命周期也要跟着插件行走，否则重挂会撞 already registered。
import { bootstrapApplication } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { ConfigFormsInMemory, provideClientChain } from "@morlay/zephyr-app/ui";
import { SessionModeLocales } from "../session-mode-locales.contribution.ts";
import { SessionModePanelTab } from "../session-mode-panel-tab.ts";
import { PANEL_ID } from "../session-mode-panel-tab.ts";
import { SidebarRightTabs } from "@morlay/zephyr-ui/contract";

describe("右栏 tab 的两段式注册", { timeout: 60_000 }, () => {
  test("类型注册上了，且 guide 页有入口", async () => {
    const app = await bootstrapApplication({
      providers: [
        ConfigFormsInMemory,
        ...provideClientChain(),
        // 注册表本身：`SessionModePanelTab` 的 `tabs.register` 要求它先建出来。
        SessionModeLocales,
        SessionModePanelTab,
      ],
      timeoutMs: 60_000,
    });
    try {
      const tabs = app.get(SidebarRightTabs);
      expect(
        tabs.entries().map((entry) => entry.id),
        "类型没注册上：SessionModePanelTab.onInit 没跑（它 inject 的 SidebarRightTabs 要先建出来）",
      ).toContain(PANEL_ID);
      expect(
        tabs.guide().map((box) => box.providerId),
        "guide 页没有入口：register 缺 guide 字段——上游 guideEntries 只来自 definition.guide（tab-registry.ts:409-411），省略即『不上 guide 页』",
      ).toContain(PANEL_ID);
    } finally {
      await app.dispose();
    }
  });

  // 判据：插件行卸载时把类型从宿主右栏注册表里摘掉，重新初始化后仍恰好一份。
  //
  // 注册表由宿主右栏行持有、活过本插件行；漏了注销时第一次挂载看不出问题，重挂才炸：
  // `sidebarRight: tab type id "@morlay/session-mode" is already registered`。
  // 所以这里在**同一份真实注册表**上走本行的卸载与再初始化：先显式 onDispose 摘除，再 onInit 重挂。
  test("卸载摘掉类型与 guide 入口，重新初始化后不撞 already registered", async () => {
    const app = await bootstrapApplication({
      providers: [
        ConfigFormsInMemory,
        ...provideClientChain(),
        SessionModeLocales,
        SessionModePanelTab,
      ],
      timeoutMs: 60_000,
    });
    try {
      const tabs = app.get(SidebarRightTabs);
      const row = app.get(SessionModePanelTab);
      const ids = (): (string | undefined)[] => tabs.entries().map((entry) => entry.id);
      const guideIds = (): string[] => tabs.guide().map((box) => box.providerId);

      expect(ids(), "首次挂载应注册面板类型").toContain(PANEL_ID);
      expect(guideIds(), "首次挂载应有 guide 入口").toContain(PANEL_ID);

      row.onDispose();
      expect(ids(), "卸载后类型不许留在宿主注册表").not.toContain(PANEL_ID);
      expect(guideIds(), "卸载后 guide 入口不许留在宿主注册表").not.toContain(PANEL_ID);

      // 旧实现没有释放：这里会抛 sidebarRight: tab type id "@morlay/session-mode" is already registered。
      expect(() => row.onInit(), "同一注册表上重新初始化不抛").not.toThrow();
      expect(
        ids().filter((id) => id === PANEL_ID),
        "重挂后类型应恰好一份",
      ).toHaveLength(1);
      expect(
        guideIds().filter((id) => id === PANEL_ID),
        "重挂后 guide 入口应恰好一份",
      ).toHaveLength(1);

      row.onDispose();
      expect(ids(), "再次卸载后同样归零").not.toContain(PANEL_ID);
      expect(guideIds(), "再次卸载后 guide 入口同样归零").not.toContain(PANEL_ID);
    } finally {
      await app.dispose();
    }
  });
});
