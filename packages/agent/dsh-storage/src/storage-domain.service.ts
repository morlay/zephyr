// storage-domain 行：**自己装配**（不挂上游 `apply`）。
//
// 上游 `apply` 用 `ctx.inject(['storage.backend.json'], …)` 在自己的 fiber 里等后端就绪，再在回调里
// `provide('storageDomain', …)`——那条路依赖「上游 provide 的名字进根名字视图」，与我们的隔离规则冲突。
// 这里直接组合它导出的 `DomainFacility`：后端注册表就在 `Storage.backend` 上，用我们自己的面即可。
//
// **契约是值令牌**（`DomainFacility`，`InjectionToken<DomainFacilityType>("storageDomain")`）：上游把它
// 声明成 `Context` 上的一个普通值（`storageDomain?: DomainFacility`），不是服务类，所以它没有实现类。
// 令牌的填充只能靠**行在 mount 期按名字发布**（与上游 `apply` 里那句 `provide('storageDomain', …)` 同一个名字），
// 见 `onInit` 那一行 `ctx.reflect.provide`。
import { DomainFacility } from "@deepseek-ai/dsh-storage-domain";
import { inject, Injectable, Logger, type Context, type OnInit } from "@morlay/zephyr";
import { Storage } from "@morlay/dsh-storage/contract";

/** 契约令牌的注册名（上游按这个名字发布 `DomainFacility`）。 */
const STORAGE_DOMAIN_SERVICE = "storageDomain";

/**
 * `DomainFacility` 需要行的三样能力：`effect`（生命周期）、`storage`（后端 + 数据面）
 * 与 **`logger`**（`domain/changed` 监听器失败时它要 `ctx.logger.warn`——缺了就是
 * `Cannot read properties of undefined (reading 'warn')`，且会把 workspace 的 create 留在待恢复状态）。
 */
interface FacilityHost {
  readonly ctx: { effect: Context["effect"]; storage: Storage; logger: Logger };
}

@Injectable()
export class StorageDomainDefault implements OnInit {
  private readonly storage = inject(Storage);

  private readonly logger = inject(Logger);

  private facility: DomainFacility | undefined;

  /** 行配置（装配面用 `configure(StorageDomainDefault, { backend })` 给）。 */
  private readonly backend: string;

  /**
   * @param rowConfig - 行配置；`backend` 是默认路由的后端名（KV 域按它找 `ctx.storage.backend`）。
   */
  /**
   * 行配置的归一化：`configure(StorageDomainDefault, { backend: "rdb" })` 要靠它落地
   * （没有 `static Config` 时 feature 不会作用到条目上）。
   */
  static Config(input?: { readonly backend?: string }): { readonly backend: string } {
    return { backend: input?.backend ?? "json" };
  }

  constructor(rowConfig?: { readonly backend?: string }) {
    // 缺省 `json`：那是 `provideStorageJson` 装的后端名。换成 rdb 的部署显式给。
    this.backend = rowConfig?.backend ?? "json";
  }

  onInit(ctx: Context): void {
    // `ctx.extend()` 的父上下文不会被改：子 ctx 只是把 `storage` / `logger` 两个槽位影子化。
    const facility = new DomainFacility(
      ctx.extend({ storage: this.storage, logger: this.logger }),
      { backend: this.backend, routes: {} },
    );
    this.facility = facility;
    // 令牌注册：`inject(DomainFacility)` / `app.get(DomainFacility)` 读到的就是这一个实例。
    ctx.reflect.provide(STORAGE_DOMAIN_SERVICE, facility);
    const unmount = this.storage.mount("domain", facility);
    ctx.effect(() => () => {
      // 卸载顺序：先关这一行自己开的 domain，再把它从 hub 上摘下来。
      void this.closeAll();
      unmount();
    });
  }

  /** 关掉所有仍开着的 domain（行卸载时用）。 */
  async closeAll(): Promise<void> {
    if (this.facility === undefined) return;
    await this.facility.closeAll();
  }

  /** facility 在 `onInit` 里建；之前取用它属于装配顺序错误。 */
  private opened(): DomainFacility {
    if (this.facility === undefined) throw new Error("storage-domain 未初始化：装配顺序错误");
    return this.facility;
  }

  /** 数据面：按 spec 打开一个 domain（转发给 facility）。 */
  open(spec: Parameters<DomainFacility["open"]>[0]): ReturnType<DomainFacility["open"]> {
    return this.opened().open(spec);
  }

  /** 按名字取已打开的 domain（转发给 facility）。 */
  get(name: Parameters<DomainFacility["get"]>[0]): ReturnType<DomainFacility["get"]> {
    return this.opened().get(name);
  }
}

export type { FacilityHost };
