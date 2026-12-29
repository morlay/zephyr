// 本包字典的唯一注册处：上游 `locale.register` 对同一 namespace + locale 二次注册会抛，
// 所以座位与面板都只经这里 `bind`，不各自注册。
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";

import { LOCALE_NS, en, zh, type NotificationsLocaleKey } from "./locales.ts";
import { Locale } from "@morlay/zephyr-ui/contract";

/** 本包字典的翻译座：`t` 的键集合就是字典的键集合。 */
export type NotificationsTranslate = (key: NotificationsLocaleKey) => string;

@Injectable()
export class NotificationsLocales implements OnInit, OnDispose {
  // 字典面直接用契约类：字典名只在本包注册，不扩张上游的 namespace 类型表。
  // `register` 的返回值必须是上游的 disposer：行卸载时上游注册表里不许留这一份。
  private readonly locale = inject(Locale);

  /** 字典的撤销面（归本行自己的 fiber：我们不 provide 字典，上游注册表才持有它）。 */
  private release: (() => void)[] | undefined;

  onInit(): void {
    // 单语言那一档（`register(ns, locale, dict)`）：键域由注册处给的字典对象定。
    this.release = [
      this.locale.register(LOCALE_NS, "zh", zh),
      this.locale.register(LOCALE_NS, "en", en),
    ];
  }

  onDispose(): void {
    for (const release of this.release ?? []) release();
    this.release = undefined;
  }

  /** 本包字典绑定后的翻译座。 */
  t(): NotificationsTranslate {
    return this.locale.bind(LOCALE_NS);
  }
}
