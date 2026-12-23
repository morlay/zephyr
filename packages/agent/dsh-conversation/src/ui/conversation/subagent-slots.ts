// 子代理的本仓行：只注册 `subagent` 字典的数据（八语言）。
//
// 座位是 `SubagentReadOnlySeat`（`conversation.composer` 的只读态）；会话面板里的子智能体分节由 `SubagentActivities`
// （`sessionPanelActivities` 的 `subagents` 活动）提供。不装上游 `ui-subagent` 行：它的血缘面包屑与拖拽投放
// 都不在本仓（见设计已知限制）。
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { LocaleRegistrar } from "@morlay/zephyr-ui/contract";
import { SUBAGENT_LOCALES, SubagentDictionary } from "./subagent.locales.ts";

/** 子代理的行：字典数据（活动行在 `subagent-activities.ts`、座位在 `subagent-readonly.seat.tsx`）。 */
@Injectable()
export class SubagentSlots implements OnInit, OnDispose {
  private readonly localeRegistrar: LocaleRegistrar = inject(LocaleRegistrar);

  private dispose: (() => void) | undefined;

  /** 装配期：注册 `subagent` 字典的八语言数据。 */
  onInit(): void {
    this.dispose = this.localeRegistrar.register(SubagentDictionary, SUBAGENT_LOCALES);
  }

  /** 卸载：撤掉字典数据注册。 */
  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }
}
