// 视图 tab 文案的本仓行：只注册 `conversationViewTab` 字典的数据（八语言）。
//
// 消费方是会话头座位（`conversation-session-header.seat.tsx`）：它渲染视图 tab，按视图 id 取这份字典。
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";
import { LocaleRegistrar } from "@morlay/zephyr-ui/contract";
import { VIEW_TAB_LOCALES, ViewTabDictionary } from "./view-tab.locales.ts";

/** 视图 tab 文案的行：字典数据（消费方是会话头座位）。 */
@Injectable()
export class ViewTabLocales implements OnInit, OnDispose {
  private readonly localeRegistrar: LocaleRegistrar = inject(LocaleRegistrar);

  private dispose: (() => void) | undefined;

  /** 装配期：注册 `conversationViewTab` 字典的八语言数据。 */
  onInit(): void {
    this.dispose = this.localeRegistrar.register(ViewTabDictionary, VIEW_TAB_LOCALES);
  }

  /** 卸载：撤掉字典数据注册。 */
  onDispose(): void {
    this.dispose?.();
    this.dispose = undefined;
  }
}
