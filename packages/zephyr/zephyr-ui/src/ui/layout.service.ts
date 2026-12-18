import * as LayoutPlugin from "@deepseek-ai/dsh-client-ui-layout/client";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { LocaleClient } from "@morlay/zephyr-ui/contract";
import { SlotsClient as Slots } from "@morlay/zephyr-ui/contract";
import { LayoutClient, ShortcutsClient, ThemeClient } from "@morlay/zephyr-ui/contract";

@Injectable()
export class LayoutDefault extends fromCordis(LayoutClient, LayoutPlugin, {
  // 上游名 → 令牌：注入字段与交给上游的 deps 都由这张表派生（字段名就是上游名）。
  deps: { slots: Slots, theme: ThemeClient, locale: LocaleClient, shortcuts: ShortcutsClient },
}) {}
