// 布局行：**本包自己的实现**（不再经 `fromCordis` 代理上游 `ui-layout` 插件）。
//
// 为什么要自己写：上游壳是经代理行挂的上游插件本体，它的 store 写口拿不到——`panelInfo` 的选中项没法被
// 地址反向注入、栏宽也没法在 URL 与持久化之间统一（见设计与 [ADR 设置由弹窗改页面]）。所以这里重写
// 布局壳与其 store，`Layout` 契约面的成员与语义不变（未注册的 `main` 键 `selectPanel` 仍抛）。
//
// 这一行顶掉上游插件 `apply` 的全部职责：`root` 位置的壳注册（含 children 声明与 store 座位）、
// `panelInfo` 的 root 标准源、面板清单变化时丢掉失效的选中项，以及主题快照的 DOM 投影。
//
// 上游升版时这一处要跟着对齐（与设置壳一起，见本包 ADR 与设计的「风险」一节）；对齐靠外观回归（人工判据）。
import type { HostObservable } from "@deepseek-ai/dsh-client-ui-slots/client";
import { createSnapshotStore } from "@deepseek-ai/dsh-client-store";
import type { MainPanelId, PanelInfo } from "@deepseek-ai/dsh-client-ui-layout/client";
import type { ThemeSnapshot } from "@deepseek-ai/dsh-client-ui-theme/client";
import { inject, Injectable, type Context, type OnDispose, type OnInit } from "@morlay/zephyr";
import {
  LayoutClient,
  LocaleClient,
  LocaleRegistrar,
  SlotRegistrar,
  ShortcutsClient,
  SlotsClient as Slots,
  ThemeClient,
} from "@morlay/zephyr-ui/contract";
// 布局壳与它的 store 住 `./layout/`（与这一行同在 ui 面）：组件面与 ui 面之间没有合法说明符
// ——跨面要包名出口，而浏览器半不许引本包根（zephyr-faces 的两条判据）。
import { LayoutFrame } from "./layout/Frame.tsx";
import {
  LAYOUT_WIDTHS_STORAGE_KEY,
  createLayoutStore,
  saveLayoutWidths,
  type LayoutStoreHandle,
} from "./layout/stores.ts";
import { ThemePresenter } from "./layout/theme-presenter.ts";
import { sidebarToggleCommand } from "./layout/shortcuts.ts";
import { CommonDictionary } from "./locales/dsh-client-locale.locales.ts";
import { ShortcutsLayoutDictionary } from "./locales/dsh-client-ui-layout.locales.ts";
import { RootSlot } from "./slots/dsh-client-ui-renderer.slots.ts";
import type { SlotsRuntimeFace } from "./slot-registration.ts";

/** 布局 store 的实例类型。 */
type LayoutInstance = ReturnType<LayoutStoreHandle["create"]>;

/**
 * `Layout` 契约的实现：布局壳与它的 store 都在本包（见模块说明）。
 */
@Injectable()
export class LayoutDefault extends LayoutClient implements OnInit, OnDispose {
  private readonly slots: SlotsRuntimeFace = inject(Slots);

  private readonly registrar = inject(SlotRegistrar);

  private readonly theme = inject(ThemeClient);

  private readonly shortcuts = inject(ShortcutsClient);

  private readonly locale = inject(LocaleClient);

  /** 字典的注册面（`shortcuts.layout` 的 `toggle` 文案由它装好，快捷键命令才读得到）。 */
  private readonly locales = inject(LocaleRegistrar);

  /** store 实例（`onInit` 建，卸载时丢）。 */
  private instance: LayoutInstance | undefined;

  /** `panelInfo` 的宿主读口（`onInit` 之后才可读）。 */
  private panelInfoSource: HostObservable<PanelInfo> | undefined;

  /** 当前那次 pending 导航的取消控制（下一次导航开始时换掉，旧的那次被 abort）。 */
  private navigation = new AbortController();

  /** 卸载时要撤的全部（顺序无关：注册、标准源、持久化写回与主题投影）。 */
  private readonly disposers: Array<() => void> = [];

  /**
   * 当前选中的 `main` 面板（`null` 显示当前会话）。
   *
   * 是 root 标准源的一部分（`usePanelInfo`），也是路由层与上游公开面的共同写口。
   */
  get panelInfo(): HostObservable<PanelInfo> {
    this.panelInfoSource ??= {
      getSnapshot: () => this.instanceOf().getSnapshot().panelInfo,
      subscribe: (listener) => this.instanceOf().subscribe(listener),
    };
    return this.panelInfoSource;
  }

  /**
   * 选中一个全局面板（不改当前会话）。
   * @param panelId - 已注册的 `main` 键，或 `null` 显示当前会话。
   * @throws 选中的 `main` 键没有注册；抛出时保留原来的选中项。
   */
  selectPanel(panelId: MainPanelId | null): void {
    if (panelId !== null && !this.hasMainPanel(panelId)) {
      throw new Error(`layout.selectPanel: main panel "${panelId}" is not registered`);
    }
    this.navigation.abort();
    this.instanceOf().actions.selectPanel(panelId);
  }

  /**
   * 开始一次异步导航，取代之前那次 pending 的导航。
   * @returns 会被下一次导航或本行卸载 abort 的信号。
   */
  beginNavigation(): AbortSignal {
    this.navigation.abort();
    this.navigation = new AbortController();
    return this.navigation.signal;
  }

  /** 切换左栏（收起 ⟷ 契约缺省宽；窄帧上只翻临时展开）。 */
  toggleSidebar(): void {
    this.instanceOf().actions.toggleSidebar();
  }

  /**
   * 上报右栏的呈现（不改它的展开状态）。
   * @param track - 右栏正常宽是否占一条栅格轨道（含全屏盖在其上的情形）。
   * @param fullscreen - 右栏是否盖住整帧并藏掉外侧拖拽手柄（与底下的轨道无关）。
   */
  openRightbar(track: boolean, fullscreen: boolean): void {
    this.instanceOf().actions.openRightbar(track, fullscreen);
  }

  /** 上报右栏隐藏：没有轨道、没有手柄。 */
  closeRightbar(): void {
    this.instanceOf().actions.closeRightbar();
  }

  /**
   * 装上布局行：建 store 与持久化、注册 `root` 的壳、贡献 `panelInfo` 标准源、把主题投到 document。
   * @param ctx - 本行的 ctx（订阅主题变化用）。
   */
  onInit(ctx: Context): void {
    // 栏宽的持久化目标：沿用上游同一个键（值形状也是同一份 `{ sidebar, rightbar }`）。
    const saved = createSnapshotStore<unknown>(null, {
      persist: { name: LAYOUT_WIDTHS_STORAGE_KEY },
    });
    const handle = createLayoutStore(saved.getSnapshot());
    const instance = handle.create();
    // 一个实例：组件与 `Layout` 契约面读写的是同一份状态（store 声明里的 `create` 收成单例）。
    const store: LayoutStoreHandle = { ...handle, create: () => instance };
    this.instance = instance;
    this.disposers.push(saveLayoutWidths(instance, saved));

    const panelInfo = this.panelInfo;
    this.disposers.push(this.registrar.provideRoot({ hooks: { panelInfo } }));

    const sidebarOccupied: HostObservable<boolean> = {
      getSnapshot: () => this.slots.entries("sidebar").length > 0,
      subscribe: (listener) => this.slots.subscribe("sidebar", listener),
    };
    const foldedLandscape: HostObservable<boolean> = this.foldedLandscapeSource();
    this.disposers.push(
      this.registrar.register(RootSlot, LayoutFrame, {
        store,
        locale: CommonDictionary,
        inject: () => ({ hooks: { foldedLandscape, sidebarOccupied } }),
        registrant: "zephyr-ui: layout",
      }),
    );

    this.retainMainPanels();
    this.disposers.push(this.slots.subscribe("main", this.retainMainPanels));

    // 主题的 DOM 投影：初始快照写一次，之后跟着 `theme/change` 事件走（不走 React）。
    const presenter = new ThemePresenter();
    presenter.start();
    presenter.apply(this.theme.getTheme());
    const offTheme = ctx.on("theme/change", (snapshot: ThemeSnapshot) => {
      presenter.apply(snapshot);
    });
    this.disposers.push(() => {
      offTheme();
      presenter.dispose();
    });
    this.registerShortcut();
  }

  /**
   * 侧栏切换快捷键（`sidebar.left.toggle`）：显示名走布局行自己的 `shortcuts.layout` 字典，
   * 处理调 {@link toggleSidebar}；卸载由 `disposers` 撤销（装配重装两次不报重复 id）。
   */
  private registerShortcut(): void {
    // `ShortcutsLayoutDictionary` **不在** `src/ui/locales/index.ts` 的 `localeDictionaries` 自动清单里
    // （那份清单只列 ContextMenu / FileDrag / SidebarRight），所以这里注册是必需的，不是兜底。
    this.disposers.push(this.locales.register(ShortcutsLayoutDictionary));
    const t = this.locale.bind("shortcuts.layout");
    this.disposers.push(
      this.shortcuts.register(
        sidebarToggleCommand({
          label: () => t("toggle"),
          run: () => {
            this.toggleSidebar();
          },
        }),
      ),
    );
  }

  /** 卸载：撤掉壳注册、标准源、持久化写回与主题投影，并使 pending 导航失效。 */
  onDispose(): void {
    this.navigation.abort();
    for (const dispose of this.disposers.splice(0)) dispose();
  }

  /** @returns store 实例；`onInit` 之前被调用是装配顺序错误。 */
  private instanceOf(): LayoutInstance {
    if (this.instance === undefined) {
      throw new Error("layout 未初始化：装配顺序错误（onInit 之前被调用）");
    }
    return this.instance;
  }

  /**
   * `main` 有没有这个条目（`selectPanel` 的校验面）。
   * @param id - `main` 的条目键。
   * @returns 有则为 true。
   */
  private hasMainPanel(id: MainPanelId): boolean {
    return this.slots.entries("main").some((entry) => entry.options.key === id);
  }

  /** 按当前注册的 `main` 键丢掉已不存在的选中项。 */
  private readonly retainMainPanels = (): void => {
    this.instanceOf().actions.retainMainPanels(
      this.slots
        .entries("main")
        .flatMap((entry) => (entry.options.key === undefined ? [] : [entry.options.key])),
    );
  };

  /**
   * 折叠屏横屏的姿态（`device-posture`）：没有媒体能力的无头装配恒为 `false`。
   * @returns 那个布尔量的宿主读口。
   */
  private foldedLandscapeSource(): HostObservable<boolean> {
    const query =
      typeof matchMedia === "function"
        ? matchMedia("(device-posture: folded) and (orientation: landscape)")
        : undefined;
    return {
      getSnapshot: () => query?.matches ?? false,
      subscribe: (listener) => {
        query?.addEventListener("change", listener);
        return () => {
          query?.removeEventListener("change", listener);
        };
      },
    };
  }
}
