// `settings.section.view` 工厂：一个分节的内容（`settings.section` 位置命中的那一格）。
//
// 与上游 `ui-settings-general` 的同名工厂等价（上游行装了时由它提供）：同 key 的工厂只能有一个
// （内核 `registerFactory` 对重复 key 抛），装配面二选一。
import type { ReactNode } from "react";
import type { FactoryComponentPropsOf } from "@morlay/zephyr-ui/contract";
import { SETTINGS_SECTION_KEY } from "./defaults.ts";

/**
 * 渲染一个分节的内容（`settings.section` 里 `only: id` 的那一格）。
 * @param props - 工厂给的 `{ id, close }` 与子位置渲染面。
 * @returns 渲染结果。
 */
export function SettingsSectionView({
  id,
  close,
  renderSlot,
}: FactoryComponentPropsOf<"settings.section.view">): ReactNode {
  return renderSlot(SETTINGS_SECTION_KEY, { close }, { only: id });
}
