/**
 * 设置面的**两段**：入口行（`configForms` / `settingsSchema` 的真实现）与页面（zephyr 页面壳、上游内容重放、
 * 侧栏入口与模型选择器）。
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
import {
  CredentialsEndpointClient,
  ModelsEndpointClient,
  SettingsEndpointClient,
} from "@morlay/dsh-setting/ui";
import { ConnectorsExtraGroups, McpManagerEndpointClient } from "@morlay/dsh-agent/ui";
import { WebEndpointClient } from "@morlay/dsh-web-access/ui";
import { SettingsPageSeat, SettingsSectionViewRow } from "@morlay/zephyr-ui/ui";
import { ModelSelectionSlots } from "../model-selection-slots.ts";
import {
  SettingsContentSlots,
  SettingsSidebarSlots,
  upstreamSettingsShell,
} from "../settings-content-slots.ts";
import { SettingsDictionary } from "../settings-dictionary.ts";
import { SettingsEntrySeat, SettingsGeneralSlots } from "../settings-general-slots.tsx";
import { SettingsHost } from "../settings-host.ts";
import { SettingsModelsSlots } from "../settings-models-slots.ts";
import {
  SettingsAgentLoopCard,
  SettingsShellCard,
  SettingsSubagentCard,
  SettingsWebSearchCard,
} from "../settings-plugins-cards.ts";
import { provideConversationUi } from "../conversation-ui.provide.ts";
import type { ProviderEntry } from "@morlay/zephyr";
import { provideSettingHost, provideSettingUi } from "../setting-ui.provide.ts";

/**
 * 清单里的**类条目**（`provide([...])` 里直接写类名的那几条）：`{ provide, useFactory }` 这类值条目不算
 * （它的工厂函数每次构造都是新引用，按类条目比才稳定）。
 * @param list - provider 清单。
 * @returns 类条目。
 */
function classRowsOf(list: readonly ProviderEntry[]): readonly unknown[] {
  return list.filter((entry) => typeof entry === "function");
}

describe("设置面的两段", () => {
  test("入口行装 `settings` 组的客户端形态、上游行本身与 `settingsSchema` 的令牌拥有者", () => {
    // 三行：客户端形态（装载行照它挂 `remote.settings`）+ 上游行本身（`configForms`）
    // + `settingsSchema` 的令牌拥有者（上游 apply 顺手注册它，但装配预检早于 onInit，令牌条目只能由清单给）。
    // 形态行必须在 `SettingsHost` 之前：后者的 apply 期就读 `ctx.remote.settings`。
    expect(provideSettingHost()).toEqual([
      SettingsEndpointClient,
      // 三组设置页卡片要的关联服务（`remote:web` / `remote:credentials` / `remote:models`）。
      CredentialsEndpointClient,
      ModelsEndpointClient,
      McpManagerEndpointClient,
      WebEndpointClient,
      ConnectorsExtraGroups,
      SettingsHost,
      SettingsSchemaDefault,
    ]);
    // 页面位置不许混进入口行：两段是两件事（面 / 页面），混在一起就没有「谁提供 configForms」这层边。
    expect(provideSettingHost()).not.toContain(SettingsPageSeat);
    expect(provideSettingHost()).not.toContain(SettingsContentSlots);
    expect(provideSettingHost()).not.toContain(SettingsModelsSlots);
    expect(provideSettingHost()).not.toContain(ModelSelectionSlots);
  });

  test("页面段：zephyr 页面壳 + 上游内容重放 + 子位置声明 + 侧栏入口座位 + 模型选择器", () => {
    // **不装上游 `ui-settings-general` 那一行**（整插件：内容与 dialog 壳一起，而壳与页面座位二选一——
    // 它与 `SettingsSectionViewRow` 都注册 `settings.section.view`）。内容由 `SettingsContentSlots` 重放。
    expect(classRowsOf(provideSettingUi())).toEqual([
      SettingsPageSeat,
      SettingsSectionViewRow,
      SettingsContentSlots,
      SettingsSidebarSlots,
      // 侧栏设置入口的座位（影子 `sidebar.settings`）：不装路由行时它自己不注册。
      SettingsEntrySeat,
      SettingsModelsSlots,
      ModelSelectionSlots,
    ]);
    // 字典令牌的工厂条目（`inject(SettingsDictionary)` 得 `.t`）：入口座位与通用分节的文案经它取。
    expect(provideSettingUi(), "设置面字典的令牌由本段提供").toContainEqual({
      provide: SettingsDictionary,
      useFactory: expect.any(Function),
    });
    expect(provideSettingUi()).not.toContain(SettingsHost);
  });

  test("整装入口装 4 张内置配置卡片（注册在 `plugins.item`；要 `provideSettingHost()` 挂的 remote 组）", () => {
    expect(classRowsOf(provideConversationUi())).toEqual(
      expect.arrayContaining([
        SettingsWebSearchCard,
        SettingsSubagentCard,
        SettingsAgentLoopCard,
        SettingsShellCard,
      ]),
    );
    // 卡片不在页面段里：那一层没有 remote 组，卡片行装不上。
    expect(classRowsOf(provideSettingUi())).not.toContain(SettingsWebSearchCard);
  });

  test("`upstreamSettingsShell`：设置面切回上游形态（换回上游那一行，只切壳与内容）", () => {
    // 不装路由行的装配用它：上游 `ui-settings-general` 一次注册内容与 dialog 壳（`SettingsRoot`），
    // 于是「不装路由行时上游行为不变」成立。
    const upstream = provideSettingUi(upstreamSettingsShell);
    expect(upstream).toContain(SettingsGeneralSlots);
    // zephyr 形态那几行全剔（上游那一行自己注册 `settings.section.view`，与 `SettingsSectionViewRow` 同 key）。
    for (const row of [
      SettingsPageSeat,
      SettingsSectionViewRow,
      SettingsContentSlots,
      SettingsSidebarSlots,
      SettingsEntrySeat,
    ]) {
      expect(upstream).not.toContain(row);
    }
    // 模型那两行两种形态都在（feature 只切设置面的壳与内容）。
    expect(upstream).toContain(SettingsModelsSlots);
    expect(upstream).toContain(ModelSelectionSlots);
    expect(provideSettingUi()).not.toContain(SettingsGeneralSlots);
  });

  test("整装入口按依赖顺序组合两段：入口行在前、页面在后", () => {
    const entry = provideConversationUi();
    const hostAt = entry.indexOf(SettingsHost);
    const pageAt = entry.indexOf(SettingsContentSlots);
    expect(hostAt, "整装入口要装设置入口行").toBeGreaterThanOrEqual(0);
    expect(pageAt, "整装入口要装设置页内容").toBeGreaterThan(hostAt);
  });

  test("形态 feature 从整装入口传下去：`provideConversationUi(upstreamSettingsShell)` 是上游形态", () => {
    // 装配面只写一个入口：不装路由行的装配写 `provideConversationUi(upstreamSettingsShell)`。
    const upstream = classRowsOf(provideConversationUi(upstreamSettingsShell));
    expect(upstream).toContain(SettingsGeneralSlots);
    for (const row of [
      SettingsPageSeat,
      SettingsSectionViewRow,
      SettingsContentSlots,
      SettingsSidebarSlots,
      SettingsEntrySeat,
    ]) {
      expect(upstream).not.toContain(row);
    }
    // 默认（zephyr 形态）：页面壳那几行在，上游行不在。
    const zephyr = classRowsOf(provideConversationUi());
    expect(zephyr).toContain(SettingsContentSlots);
    expect(zephyr).not.toContain(SettingsGeneralSlots);
  });

  test("两形态切换口从 barrel 出；入口行段不出（包内自用）", async () => {
    const barrel = await readFile(join(import.meta.dirname, "../index.ts"), "utf8");
    expect(barrel, "装配面只从 barrel 取整装入口").toContain("provideConversationUi");
    expect(barrel, "页面段的装配函数与形态 feature 是装配面的切换口").toContain("provideSettingUi");
    expect(barrel, "切回上游形态的 feature").toContain("upstreamSettingsShell");
    expect(barrel, "入口行段（`configForms` / `settingsSchema`）不从 barrel 出").not.toContain(
      "provideSettingHost",
    );
  });
});
