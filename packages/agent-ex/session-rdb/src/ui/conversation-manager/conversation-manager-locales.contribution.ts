// 本包字典的唯一注册处：上游 `locale.register` 对同一 namespace + locale 二次注册会抛，
// 所以页面视图与 nav 行都只经这里 `bind`，不各自注册。
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";

import { NS, en, zh } from "./locales.ts";
import type { ConversationManagerTranslate } from "./locales.ts";
import { Locale } from "@morlay/zephyr-ui/contract";

export type { ConversationManagerTranslate };

// `Locale.register` 的返回值**必须**是上游那个 disposer（`:390-441`）：行卸载时上游注册表里不许留这一份。
// `bind(ns)` 给的是 `(key: string) => string`，对得上本包的 `ConversationManagerTranslate`（键更窄即可）。
@Injectable()
export class ConversationManagerLocales implements OnInit {
  private readonly locale = inject(Locale);

  onInit(ctx: Context): void {
    ctx.effect(() => this.locale.register(NS, "zh", zh), "conversationManager: locale zh");
    ctx.effect(() => this.locale.register(NS, "en", en), "conversationManager: locale en");
  }

  /** 本包字典绑定后的翻译座。 */
  t(): ConversationManagerTranslate {
    return this.locale.bind(NS);
  }
}
