// 行：`settings.section.view` 工厂与它的 `settings.section` 子位置声明。
//
// 装配面在**没有装上游设置行**时装它；装了 `ui-settings-general` 的装配由上游那份提供——同 key 的工厂
// 只能有一个（内核 `registerFactory` 对重复 key 抛「already has a definition」）。
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { SlotRegistrar } from "@morlay/zephyr-ui/contract";
import { SettingsSectionViewFactory } from "../slots/dsh-client-ui-settings.slots.ts";
import { SETTINGS_SECTION_KEY } from "./defaults.ts";
import { SettingsSectionView } from "./section-view.tsx";

/** 设置分节视图那一行：注册 `settings.section.view` 工厂并声明 `settings.section`。 */
@Injectable()
export class SettingsSectionViewRow implements OnInit, OnDispose {
  private readonly registrar = inject(SlotRegistrar);

  private disposeFactory: (() => void) | undefined;

  /** 注册工厂（带 `settings.section` 的子位置声明）。 */
  onInit(): void {
    this.disposeFactory = this.registrar.registerFactory(
      SettingsSectionViewFactory,
      SettingsSectionView,
      { children: { [SETTINGS_SECTION_KEY]: { kind: "list", scope: "root" } } },
    );
  }

  /** 卸载：撤掉工厂注册。 */
  onDispose(): void {
    this.disposeFactory?.();
    this.disposeFactory = undefined;
  }
}
