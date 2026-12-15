// 右键菜单行（上游 ui-context-menu 的行为 + 座位）：
//   - ContextMenusBehavior：契约面与交互状态（菜单 store / 快照源 / 注册表），上游 apply 的行为逻辑；
//   - MenuOverlaySeat：`shell.overlay` 的菜单浮层座位（组件、字典、store、注入面由座位钩子交出）；
//   - ContextMenusContribution：工厂（省略号按钮）与 root 标准源（useContextMenu）。
//
// 位置类与字典类是生成物（./slots、./locales）；字典数据在 @LocaleNamespace 上，由机制自动注册。
import type { SyncedConfig } from "@deepseek-ai/dsh-client-config/types";
import { createSnapshotStore } from "@deepseek-ai/dsh-client-store";
import type {
  ContextMenuTargetMap,
  MenuContribution,
} from "@deepseek-ai/dsh-client-ui-context-menu/client";
import { ContextMenuButton } from "@deepseek-ai/dsh-client-ui-context-menu/src/client/Button.tsx";
import { isContextMenuTrigger } from "@deepseek-ai/dsh-client-ui-context-menu/src/client/external-trigger.ts";
import { MenuRegistry } from "@deepseek-ai/dsh-client-ui-context-menu/src/client/registry.ts";
import { createMenuStore } from "@deepseek-ai/dsh-client-ui-context-menu/src/client/store.ts";
import { menuTargetKey } from "@deepseek-ai/dsh-client-ui-context-menu/src/client/target-key.ts";
import { createContextMenuBindings } from "@deepseek-ai/dsh-client-ui-context-menu/src/client/trigger.ts";
import type {
  ContextMenuTarget,
  MenuPoint,
  MenuResolution,
} from "@deepseek-ai/dsh-client-ui-context-menu/src/client/types.ts";
import { MenuOverlay } from "@deepseek-ai/dsh-client-ui-context-menu/src/client/View.tsx";
import type { ContextMenuConfig } from "@deepseek-ai/dsh-client-ui-context-menu/src/types.ts";
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import {
  ContextMenusClient,
  FactorySeat,
  RootStandard,
  RootStandardSource,
  Seat,
  ShortcutsClient,
  SlotFactorySeat,
  SlotSeat,
  type StoreDecl,
} from "@morlay/zephyr-ui/contract";
import { ContextMenuDictionary } from "./locales/dsh-client-ui-context-menu.locales.ts";
import { ContextMenuButtonFactory } from "./slots/dsh-client-ui-context-menu.slots.ts";
import { ShellOverlayEntries, ShellOverlaySlot } from "./slots/dsh-client-ui-layout.slots.ts";
import { fixedSyncedConfig } from "./synced-ref.ts";

/** Host 同步通道缺省时每次准备菜单的预算（上游默认值）。 */
const ABSENT_RESOLUTION_TIMEOUT_MS = 1000;

/**
 * 菜单浮层进 / 出场的时长（毫秒），与上游 `ui-primitives` 的 `MENU_TRANSITION_MS` 同一个数：
 * 关闭要等退场动画走完再收尾，替换（换锚点重开）用最短的那一档。
 */
const MENU_TRANSITION_MS = { enter: 40, dismiss: 80, replace: 10, prepare: 20 } as const;

/** 一次打开的菜单：解析结果、订阅与打开点。 */
interface OpenOccurrence {
  readonly resolution: MenuResolution;
  readonly unsubscribe: () => void;
  readonly target: ContextMenuTarget;
  readonly point: MenuPoint;
}

/**
 * 右键菜单的行为类（单例，同时就是 `contextMenus` 契约面）。
 */
@Injectable()
export class ContextMenusBehavior extends ContextMenusClient implements OnInit {
  /** 快捷键目录（按钮工厂的 hooks 读它）。 */
  readonly shortcuts = inject(ShortcutsClient);

  /** 当前菜单的目标（null = 没有打开）。 */
  readonly active = createSnapshotStore<ContextMenuTarget | null>(null);

  /** 打开当前浮层的元素实例 id。 */
  readonly opener = createSnapshotStore<string | null>(null);

  /** 菜单 store（浮层组件用）。 */
  readonly store: ReturnType<typeof createMenuStore>;

  /** 菜单打开时记下的焦点元素（关闭后还原）。 */
  returnFocus: HTMLElement | null = null;

  /** 字典令牌（`inject(字典类)` 得字典实例，`.t` 是翻译函数）。 */
  private readonly dictionary = inject(ContextMenuDictionary);

  private readonly menu = createMenuStore();

  private readonly menuInstance = this.menu.create();

  private config!: SyncedConfig<ContextMenuConfig>;

  private registry!: MenuRegistry;

  private occurrence: OpenOccurrence | undefined;

  private sequence = 0;

  private closeTimer: ReturnType<typeof setTimeout> | undefined;

  private openingTimer: ReturnType<typeof setTimeout> | undefined;

  private finishOpening: (() => void) | undefined;

  /** 已卸载（座位 / 工厂在卸载后不该再开菜单）。 */
  disposed = false;

  constructor(private readonly rowConfig?: SyncedConfig<ContextMenuConfig>) {
    super();
    this.store = { ...this.menu, create: () => this.menuInstance };
  }

  get registeredKinds() {
    return this.registry.registeredKinds;
  }

  onInit(ctx: Context): void {
    this.config = this.rowConfig ?? fixedSyncedConfig(["resolutionTimeoutMs"]);
    this.registry = new MenuRegistry(
      (message) => {
        this.notify(message ?? this.dictionary.t("failed"));
      },
      () => this.config.resolutionTimeoutMs.get() ?? ABSENT_RESOLUTION_TIMEOUT_MS,
    );
    ctx.effect(() => {
      const outside = (event: PointerEvent): void => {
        const target = event.target;
        if (event.button === 2) return;
        if (target instanceof Node && isContextMenuTrigger(target)) return;
        if (target instanceof Element && target.closest('[role="menu"]') !== null) return;
        this.close();
      };
      const context = (event: MouseEvent): void => {
        if (!event.defaultPrevented) this.close();
      };
      const escape = (event: KeyboardEvent): void => {
        if (
          this.occurrence !== undefined &&
          this.menuInstance.getSnapshot().target === null &&
          event.key === "Escape"
        ) {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.close();
        }
      };
      document.addEventListener("pointerdown", outside);
      document.addEventListener("contextmenu", context);
      window.addEventListener("keydown", escape, true);
      return () => {
        this.disposed = true;
        this.cancelOpening();
        clearTimeout(this.closeTimer);
        this.registry.dispose();
        this.menuInstance.actions.close();
        document.removeEventListener("pointerdown", outside);
        document.removeEventListener("contextmenu", context);
        window.removeEventListener("keydown", escape, true);
      };
    }, "context menu: lifetime");
  }

  register<K extends keyof ContextMenuTargetMap>(contribution: MenuContribution<K>): () => void {
    return this.registry.register(contribution);
  }

  resolve(target: ContextMenuTarget): MenuResolution {
    return this.registry.resolve(target);
  }

  open(target: ContextMenuTarget, point: MenuPoint, options?: { readonly opener: string }): void {
    if (options === undefined) {
      this.gesture(target, point);
      return;
    }
    this.show(target, point);
    this.opener.set(options.opener);
  }

  close(): void {
    this.dismiss(false);
  }

  notify(
    text: string,
    success = false,
    action?: {
      readonly label: string;
      readonly run: () => void | Promise<void>;
      readonly failureLabel: string;
    },
  ): void {
    if (this.disposed) return;
    const id = ++this.sequence;
    this.menuInstance.actions.notify({
      id,
      text,
      success,
      ...(action === undefined
        ? {}
        : {
            action: {
              label: action.label,
              onClick: () => {
                if (this.disposed || this.menuInstance.getSnapshot().notice?.id !== id) return;
                this.menuInstance.actions.notify(null);
                try {
                  void Promise.resolve(action.run()).catch(() => {
                    this.notify(action.failureLabel);
                  });
                } catch {
                  this.notify(action.failureLabel);
                }
              },
            },
          }),
    });
  }

  /** 选中一个动作：撤掉当前打开、清状态、执行并释放解析结果。 */
  select(id: string): void {
    const selected = this.occurrence?.resolution;
    this.occurrence?.unsubscribe();
    this.occurrence = undefined;
    this.active.set(null);
    this.opener.set(null);
    this.dismiss(false);
    selected?.select(id);
    selected?.dispose();
  }

  /** 重复手势（同目标同点附近）关掉，否则打开。 */
  private readonly gesture = (
    target: ContextMenuTarget,
    point: MenuPoint,
    owner?: string,
  ): void => {
    const previous = this.occurrence;
    if (
      previous !== undefined &&
      Math.hypot(previous.point.x - point.x, previous.point.y - point.y) <= 4 &&
      menuTargetKey(previous.target) === menuTargetKey(target)
    ) {
      this.close();
      return;
    }
    this.show(target, point);
    if (owner !== undefined) this.opener.set(owner);
  };

  /** 根上下文给 `useContextMenu` 的绑定（手势打开 / 关闭）。 */
  readonly bindings = createContextMenuBindings(this.gesture, () => !this.disposed);

  private readonly cancelOpening = (): void => {
    clearTimeout(this.openingTimer);
    this.finishOpening?.();
    this.finishOpening = undefined;
    this.occurrence?.unsubscribe();
    this.occurrence?.resolution.dispose();
    this.occurrence = undefined;
    this.active.set(null);
    this.opener.set(null);
  };

  private readonly dismiss = (replacing: boolean): void => {
    this.cancelOpening();
    clearTimeout(this.closeTimer);
    if (this.menuInstance.getSnapshot().target === null) return;
    this.menuInstance.actions.exit(replacing);
    this.closeTimer = setTimeout(
      () => {
        this.menuInstance.actions.close();
      },
      replacing ? MENU_TRANSITION_MS.replace : MENU_TRANSITION_MS.dismiss,
    );
  };

  private show(target: ContextMenuTarget, point: MenuPoint): void {
    const focused = document.activeElement;
    if (focused === null || focused.closest("[data-context-menu]") === null) {
      this.returnFocus = focused instanceof HTMLElement ? focused : null;
    }
    this.dismiss(true);
    const resolution = this.registry.resolve(target);
    this.active.set(target);
    let displayed = false;
    const publish = (): void => {
      if (displayed) this.menuInstance.actions.items(resolution.source.getSnapshot());
    };
    const occurrence: OpenOccurrence = {
      resolution,
      unsubscribe: resolution.source.subscribe(publish),
      target,
      point,
    };
    this.occurrence = occurrence;
    const delay = new Promise<void>((resolve) => {
      this.finishOpening = resolve;
      this.openingTimer = setTimeout(resolve, MENU_TRANSITION_MS.prepare);
    });
    void (async () => {
      await Promise.all([resolution.ready, delay]);
      if (this.occurrence !== occurrence) return;
      clearTimeout(this.closeTimer);
      this.menuInstance.actions.open(target, point);
      displayed = true;
      publish();
    })();
  }
}

/** 菜单浮层的座位：`shell.overlay` 的 `context-menu` 条目（组件 + 字典 + store + 注入面）。 */
@Seat(ShellOverlaySlot, { entry: { id: ShellOverlayEntries.contextMenu } })
export class MenuOverlaySeat extends SlotSeat<typeof ShellOverlaySlot> {
  private readonly behavior = inject(ContextMenusBehavior);

  protected override seatComponent() {
    return MenuOverlay;
  }

  protected override seatLocale() {
    return ContextMenuDictionary;
  }

  protected override seatStore(): StoreDecl | undefined {
    return this.behavior.store;
  }

  protected override seatInject() {
    return {
      hooks: { catalog: this.behavior.shortcuts.catalog },
      close: () => this.behavior.close(),
      returnFocus: () => this.behavior.returnFocus,
      select: (id: string) => this.behavior.select(id),
    };
  }
}

/** 省略号按钮的工厂座位（`contextMenu.button`）。 */
@FactorySeat(ContextMenuButtonFactory)
export class ContextMenuButtonSeat extends SlotFactorySeat {
  private readonly behavior = inject(ContextMenusBehavior);

  override seatComponent() {
    return ContextMenuButton;
  }

  protected override seatInject() {
    return {
      hooks: {
        opener: this.behavior.opener,
        registeredKinds: this.behavior.registeredKinds,
      },
      toggle: (button: string, target: ContextMenuTarget, point: MenuPoint) => {
        if (this.behavior.disposed) return;
        if (this.behavior.opener.getSnapshot() === button) {
          this.behavior.close();
          return;
        }
        this.behavior.open(target, point, { opener: button });
      },
    };
  }
}

/** root 标准源：`useContextMenu` 的手势绑定。 */
@RootStandard()
export class ContextMenusRootStandard extends RootStandardSource {
  private readonly behavior = inject(ContextMenusBehavior);

  contribution() {
    return { props: { useContextMenu: () => this.behavior.bindings } };
  }
}
