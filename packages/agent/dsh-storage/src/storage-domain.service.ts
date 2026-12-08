// storage-domain 行：**自己装配**（不挂上游 `apply`）。
//
// 上游 `apply` 用 `ctx.inject(['storage.backend.json'], …)` 在自己的 fiber 里等后端就绪，再在回调里
// `provide('storageDomain', …)`——那条路依赖「上游 provide 的名字进根名字视图」，与我们的隔离规则冲突。
// 这里直接组合它导出的 `DomainFacility`：后端注册表就在 `Storage.backend` 上，用我们自己的面即可。
//
// **这一行就是契约 `StorageDomain` 的实现**（`extends StorageDomain`）：装配第一步按契约名
// （`storageDomain`）注册进令牌表与名字视图，于是 `inject(StorageDomain)` 与上游按 `ctx.storageDomain`
// 读到的是同一个对象；数据面（`open` / `get` / `closeAll`）转发给 `onInit` 里建的上游 `DomainFacility`。
//
// **不再自己按名字发布 facility**：实现类沿用契约的注册名（`@Injectable()` 继承契约元数据），
// 那个名字已被装配器注册成这一行，`onInit` 里再 `reflect.provide` 一次就是
// `service "storageDomain" has been registered at <root>`。
import { DomainFacility } from "@deepseek-ai/dsh-storage-domain";
import type { Domain, DomainImpl } from "@deepseek-ai/dsh-storage-domain/src/domain.ts";
import type { DomainSpec } from "@deepseek-ai/dsh-storage-domain/src/spec.ts";
import { inject, Injectable, Logger, type Context, type OnInit } from "@morlay/zephyr";
import { Storage, StorageDomain } from "@morlay/dsh-storage/contract";

/**
 * `DomainFacility` 需要行的三样能力：`effect`（生命周期）、`storage`（后端 + 数据面）
 * 与 **`logger`**（`domain/changed` 监听器失败时它要 `ctx.logger.warn`——缺了就是
 * `Cannot read properties of undefined (reading 'warn')`，且会把 workspace 的 create 留在待恢复状态）。
 */
interface FacilityHost {
  readonly ctx: { effect: Context["effect"]; storage: Storage; logger: Logger };
}

@Injectable()
export class StorageDomainDefault extends StorageDomain implements OnInit {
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
    super();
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
  override open<S extends DomainSpec>(spec: S): Promise<Domain<S>> {
    return this.opened().open(spec);
  }

  /** 按名字取已打开的 domain（转发给 facility）。 */
  override get(name: string): DomainImpl | undefined {
    return this.opened().get(name);
  }
}

export type { FacilityHost };
