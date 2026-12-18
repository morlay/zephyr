// 右栏 tab 的**两段式注册**判据：类型（本文件）与正文（视图）分开，缺任何一段都不报错——
// 「guide 里没入口」与「打开后空白」是两种完全不同的故障，排查时最容易只看一段。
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

  test("行卸载时调 tabs.register 的注销函数（不保存就会残留、重挂重复注册）", async () => {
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
      expect(tabs.entries().map((entry) => entry.id)).toContain(PANEL_ID);
      // 行卸载时装配器调的就是这个钩子：不保存 disposer 时它什么也不做，注册还留在注册表里。
      app.get(SessionModePanelTab).onDispose();
      expect(tabs.entries().map((entry) => entry.id)).not.toContain(PANEL_ID);
    } finally {
      await app.dispose();
    }
  });
});
