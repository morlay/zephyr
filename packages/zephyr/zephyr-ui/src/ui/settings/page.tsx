// 设置页：`main` 位置的 `settings` 一格（地址 `/settings/{section}`）。
//
// `@PageRoute("/settings/{section}", { slots })` 把地址与它的 `slots` 关联一起声明在座位上（`slots` 里
// `{ position: SettingsSectionSlot, param: "section" }` 让路由行的规范化填缺的分节）。
// 座位不注入 `Router`（注入会让它排到路由行之后、装配期的校验读不到 `main` 的条目）：路由行在自己的
// `onInit` 里把 `Router` 交给它（`bindRouter`），壳的导航与当前分节都走那个契约面。
import { inject } from "@morlay/zephyr";
import type { ReactNode } from "react";
import {
  LocaleRegistrar,
  PageRoute,
  Router,
  Seat,
  SlotSeat,
  SlotsClient as Slots,
  type LocaleDictionaryClass,
  type LocaleSeat,
  type PropsRenderFactories,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { MainSlot } from "../slots/dsh-client-ui-layout.slots.ts";
import { SettingsSectionSlot } from "../slots/dsh-client-ui-settings.slots.ts";
import { SettingsPageDictionary } from "./defaults.ts";
import { SettingsShell } from "./shell.tsx";

/** 页面座位的 props：`main` 的座位 share + 工厂渲染面 + 本座位的字典 `t`。 */
type SettingsPageProps = SlotSeatProps<typeof MainSlot> &
  PropsRenderFactories &
  LocaleSeat<typeof SettingsPageDictionary>;

/** 设置页（`main` 位置的 `settings` 条目，绑 `/settings/{section}`）。 */
@Seat(MainSlot, { entry: { entry: "settings" } })
@PageRoute("/settings/{section}", { slots: [{ position: SettingsSectionSlot, param: "section" }] })
export class SettingsPageSeat extends SlotSeat<typeof MainSlot> {
  private readonly slots = inject(Slots);

  private readonly locales = inject(LocaleRegistrar);

  /** 路由行（由 `RouterDefault.onInit` 交过来）。 */
  private router: Router | undefined;

  private disposeDictionary: (() => void) | undefined;

  /** 装配：注册壳的字典（`settings.page`，不在自动注册清单里，这里显式注册）再交基类注册座位。 */
  override onInit(): void {
    this.disposeDictionary = this.locales.register(SettingsPageDictionary);
    super.onInit();
  }

  /** 卸载：撤字典与座位注册。 */
  override onDispose(): void {
    super.onDispose();
    this.unbindRouter();
    this.disposeDictionary?.();
    this.disposeDictionary = undefined;
  }

  /**
   * 接上路由行（可重复：换成最新那一份）。
   * @param router - 路由行的对外面。
   */
  bindRouter(router: Router): void {
    this.router = router;
  }

  /** 松开路由行（路由行卸载 / 换绑时调；壳回到「没有路由」的错误态）。 */
  unbindRouter(): void {
    this.router = undefined;
  }

  /** @returns 本座位的字典类（壳的文案走它）。 */
  protected override seatLocale(): LocaleDictionaryClass {
    return SettingsPageDictionary;
  }

  /**
   * 渲染设置页的壳。
   * @param props - `main` 的座位 share、工厂渲染面与字典 `t`。
   * @returns 渲染结果。
   */
  override renderSeat(props: SettingsPageProps): ReactNode {
    return (
      <SettingsShell
        slots={this.slots}
        router={this.router}
        renderFactorySlot={props.renderFactorySlot}
        t={props.t}
      />
    );
  }
}
