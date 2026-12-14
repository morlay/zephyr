/**
 * 设置面的**两段**：入口行（`configForms` / `settingsSchema` 的真实现）与页面位置（通用页 / 模型页 /
 * 模型选择器）。
 *
 * 两段都只被本包浏览器半的整装入口 `provideConversationUi()` 组合，装配面看到的是那一个入口：
 * 「入口行在前、页面在后」由入口内部按依赖顺序写死，调用方不再安排。
 *
 * 顺序不靠清单位置：`Theme` / `Locale` / `UiPermission` 的 `inject(ConfigForms)` 就是「提供者在前」那条边
 * （内核拓扑排序）。真装配的读数在 `apps/zephyr-custom` 的 `client-boot`——它断言 `configForms` 是上游
 * 真实现而不是占位的 `ConfigFormsDefault`；这里只钉「哪几行属于哪一段、哪一段进了整装入口」。
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { SettingsSchemaDefault } from "@morlay/zephyr-app/ui";
import { SettingsEndpointClient } from "@morlay/dsh-setting/ui";
import { ModelSelectionSlots } from "../model-selection-slots.ts";
import { SettingsGeneralSlots } from "../settings-general-slots.ts";
import { SettingsHost } from "../settings-host.ts";
import { SettingsModelsSlots } from "../settings-models-slots.ts";
import { provideConversationUi } from "../conversation-ui.provide.ts";
import { provideSettingHost, provideSettingUi } from "../setting-ui.provide.ts";

describe("设置面的两段", () => {
  test("入口行装 `settings` 组的客户端形态、上游行本身与 `settingsSchema` 的令牌拥有者", () => {
    // 三行：客户端形态（装载行照它挂 `remote.settings`）+ 上游行本身（`configForms`）
    // + `settingsSchema` 的令牌拥有者（上游 apply 顺手注册它，但装配预检早于 onInit，令牌条目只能由清单给）。
    // 形态行必须在 `SettingsHost` 之前：后者的 apply 期就读 `ctx.remote.settings`。
    expect(provideSettingHost()).toEqual([
      SettingsEndpointClient,
      SettingsHost,
      SettingsSchemaDefault,
    ]);
    // 页面位置不许混进入口行：两段是两件事（面 / 页面），混在一起就没有「谁提供 configForms」这层边。
    expect(provideSettingHost()).not.toContain(SettingsGeneralSlots);
    expect(provideSettingHost()).not.toContain(SettingsModelsSlots);
    expect(provideSettingHost()).not.toContain(ModelSelectionSlots);
  });

  test("页面段只装页面位置与模型选择器", () => {
    expect(provideSettingUi()).toEqual([
      SettingsGeneralSlots,
      SettingsModelsSlots,
      ModelSelectionSlots,
    ]);
    expect(provideSettingUi()).not.toContain(SettingsHost);
  });

  test("整装入口按依赖顺序组合两段：入口行在前、页面在后", () => {
    const entry = provideConversationUi();
    const hostAt = entry.indexOf(SettingsHost);
    const pageAt = entry.indexOf(SettingsGeneralSlots);
    expect(hostAt, "整装入口要装设置入口行").toBeGreaterThanOrEqual(0);
    expect(pageAt, "整装入口要装设置页位置").toBeGreaterThan(hostAt);
  });

  test("两段都不从 barrel 转出（包内自用，装配面只认整装入口）", async () => {
    const barrel = await readFile(join(import.meta.dirname, "../index.ts"), "utf8");
    expect(barrel, "装配面只从 barrel 取整装入口").toContain("provideConversationUi");
    // 判「那个模块有没有被 barrel 转出」而不是判名字：注释里会提到它（说明它为什么留在这里）。
    expect(barrel, "细分入口转出去 = 装配面按行拼").not.toContain("./setting-ui.provide.ts");
  });
});
