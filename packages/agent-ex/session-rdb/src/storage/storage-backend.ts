// `StorageError` 是**值**（`instanceof` 分派；契约面只出类型）：从包根（宿主值面）取。
import { StorageError } from "@morlay/dsh-storage";
import type {
  KvFacet,
  KvUnit,
  KvUnitDescriptor,
  StorageBackend,
} from "@morlay/dsh-storage/contract";
import type { StorageRepository } from "@morlay/session-rdb/contract";
import { assertUnitName } from "../data/entities/v3/storage-records.ts";

export const RDB_STORAGE_BACKEND = "rdb";

// 本后端服务**所有** storage 域，表形状照上游 `storage-sqlite`：域自己的表是 `u_<unit>_<table>`
// （`(key, value)` 一行、`value` 是整份 JSON 文档），global 单例在 `unit_globals`，域版本戳在 `units`。
//
// 表清单不由这里决定：`KvUnitDescriptor.tables` 是域声明（`defineDomain` 的 `tables`）投影出来的，
// 加一个域 / 给域加一张表都不需要改这里——打开时按声明建表即可。

// 本后端对 unit 的内部约定：关闭时把域名让回后端（上游 `KvUnit` 没有这个入口，它归"谁能再开一次"这件事）。
interface ReleasableKvUnit extends KvUnit {
  onClose(release: () => void): void;
}

export class RdbStorageBackend implements StorageBackend {
  readonly kv: KvFacet = { open: (descriptor) => this.openUnit(descriptor) };

  private readonly open = new Map<string, ReleasableKvUnit>();
  // 正在打开的名字：`open()` 要先等介质，占位必须在 await 之前，否则并发 open 会双双通过检查。
  private readonly opening = new Set<string>();
  private closed = false;

  constructor(private readonly repository: () => Promise<StorageRepository>) {}

  private async openUnit(descriptor: KvUnitDescriptor): Promise<KvUnit> {
    if (this.closed) throw new StorageError("closed", "rdb storage backend is closed");
    // 名字先过上游规则：`u_<unit>_<table>` 是 SQL 标识符片段，不合规的名字要在进 DDL 之前挡住。
    assertUnitName("unit", descriptor.name);
    for (const table of descriptor.tables) assertUnitName("table", table);
    if (this.open.has(descriptor.name) || this.opening.has(descriptor.name)) {
      throw new Error(`kv unit '${descriptor.name}' is already open (double-open is a caller bug)`);
    }
    this.opening.add(descriptor.name);

    const repository = await this.repository();
    const unit = new RdbKvUnit(repository, descriptor);
    this.open.set(descriptor.name, unit);
    this.opening.delete(descriptor.name);
    try {
      const stored = await repository.readUnitVersion(descriptor.name);
      const accepted =
        stored === descriptor.version ||
        (descriptor.compatibleVersions ?? []).includes(stored ?? -1);
      if (stored === undefined) {
        await repository.insertUnitVersion(descriptor.name, descriptor.version);
      } else if (!accepted) {
        throw new StorageError(
          "version-mismatch",
          `kv unit '${descriptor.name}' is stamped version ${stored} on the medium, ` +
            `incompatible with descriptor version ${descriptor.version}`,
        );
      }
      // 结构对齐：域声明的每张表在这里建出来（`CREATE TABLE IF NOT EXISTS`，秒级）。
      // **不搬数据**：旧形状的记录由打开路径上的域迁移搬（`sessionMigrations` 里那三条启动前提，
      // 在 storage 第一次 open 之前就跑完）。
      await repository.ensureDomainTables(descriptor.name, descriptor.tables);
    } catch (error) {
      this.open.delete(descriptor.name);
      this.opening.delete(descriptor.name);
      throw error;
    }
    unit.onClose(() => {
      this.open.delete(descriptor.name);
    });
    return unit;
  }

  async close(): Promise<void> {
    this.closed = true;
    const units = [...this.open.values()];
    this.open.clear();
    await Promise.all(units.map((unit) => unit.close()));
  }
}

// 一个 unit 的公共形态：关闭后拒写、关闭前把已接受的写排干、关闭回调把名字让回给后端。
abstract class TrackedKvUnit {
  private closed = false;

  private readonly inflight = new Set<Promise<void>>();

  private onClosed: (() => void) | undefined;

  constructor(
    protected readonly repository: StorageRepository,
    protected readonly descriptor: KvUnitDescriptor,
  ) {}

  onClose(release: () => void): void {
    this.onClosed = release;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    while (this.inflight.size > 0) {
      await Promise.allSettled(this.inflight);
    }
    this.onClosed?.();
  }

  protected async track(operation: Promise<unknown>): Promise<void> {
    const settled = operation.then(
      () => undefined,
      () => undefined,
    );
    this.inflight.add(settled);
    try {
      await operation;
    } finally {
      this.inflight.delete(settled);
    }
  }

  protected assertOpen(): void {
    if (this.closed) {
      throw new StorageError("closed", `kv unit '${this.descriptor.name}' is closed`);
    }
  }

  protected assertTable(table: string): void {
    if (!this.descriptor.tables.includes(table)) {
      throw new Error(`unit '${this.descriptor.name}' does not declare table '${table}'`);
    }
  }
}

// 一个域的所有表按 `(key, value)` 落行（`single` 与 `per-record` 两种布局在行存储里同构），
// global 单例落 `unit_globals`，版本戳按域盖在 `units` 上（与上游行存储一致）。
class RdbKvUnit extends TrackedKvUnit {
  async loadAll(): Promise<{ tables: Record<string, Record<string, unknown>>; global: unknown }> {
    this.assertOpen();
    // 空原型：表名可能是 `__proto__` 这类，普通对象字面量会被它带偏。
    const tables: Record<string, Record<string, unknown>> = Object.create(null);
    for (const table of this.descriptor.tables) tables[table] = Object.create(null);
    for (const record of await this.repository.listDomainRecords(
      this.descriptor.name,
      this.descriptor.tables,
    )) {
      (tables[record.table] ??= {})[record.key] = record.value;
    }
    return {
      tables,
      global: this.descriptor.hasGlobal
        ? await this.repository.readDomainGlobal(this.descriptor.name)
        : null,
    };
  }

  async putRecord(table: string, key: string, value: unknown): Promise<void> {
    this.assertOpen();
    this.assertTable(table);
    await this.track(this.repository.putDomainRecord(this.descriptor.name, table, key, value));
  }

  async deleteRecord(table: string, key: string): Promise<void> {
    this.assertOpen();
    this.assertTable(table);
    await this.track(this.repository.deleteDomainRecord(this.descriptor.name, table, key));
  }

  async deleteRecords(table: string, keys: readonly string[]): Promise<void> {
    this.assertOpen();
    this.assertTable(table);
    await this.track(this.repository.deleteDomainRecords(this.descriptor.name, table, keys));
  }

  async setGlobal(value: unknown): Promise<void> {
    this.assertOpen();
    if (!this.descriptor.hasGlobal) {
      throw new Error(`unit '${this.descriptor.name}' declares no global slot`);
    }
    await this.track(this.repository.writeDomainGlobal(this.descriptor.name, value));
  }
}
