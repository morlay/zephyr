import { randomUUID } from "node:crypto";
import { chmod, mkdir, open as openFile, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  fingerprintHex,
  inspectIdentity,
  rebuildTable,
  openDatabase as openRdbkitDatabase,
  runMigrations,
  type Database,
  type LibraryIdentity,
  type SchemaDrift,
} from "@morlay/zephyr-rdb";
import type { Backend } from "../backend.ts";
import { recordView } from "../record.ts";
import { catalog, persistenceState, sessionEvents, storageUnits } from "../entities/index.ts";
import { isDomainTableName } from "../entities/v3/storage-records.ts";
import { dropLegacyAttachmentRefs } from "./attachment-refs-by-event.ts";
import { applicationIdOfFingerprint, classifyStoredApplicationId } from "./identity.ts";
import { sessionMigrations } from "./migrations.ts";
import { unmarkedSchema } from "./legacy-schema.ts";
import { createReadModel } from "./read-model.ts";
import { createStorageRepository } from "./storage-repository.ts";
import {
  DEFAULT_BUSY_TIMEOUT_MS,
  DEFAULT_SQLITE_CACHE_SIZE_KB,
  DEFAULT_SQLITE_MMAP_SIZE,
  READABLE_SCHEMA_VERSIONS,
  SCHEMA_VERSION,
  SESSION_LIBRARY_NAME,
  SESSION_PERSISTENCE_SQLITE_APPLICATION_ID,
  isReadableSchemaVersion,
  type JournalMode,
} from "../version.ts";
import { backfillUsageTables, USAGE_BACKFILL_BATCH } from "./stats-backfill.ts";
import { dropRedundantIndexes } from "./redundant-indexes.ts";
import { RdbBackend } from "../backend-rdb.ts";
import { SessionStoreError } from "../errors.ts";

export type BackendConfig = (
  | {
      type: "sqlite";
      path: string;
      journalMode?: JournalMode;
      busyTimeout?: number;
      /** 页缓存（KB）；缺省 `DEFAULT_SQLITE_CACHE_SIZE_KB`（256 MB）。 */
      cacheSizeKb?: number;
      /** mmap 窗口（字节）；缺省 `DEFAULT_SQLITE_MMAP_SIZE`（1 GB），0 关闭。 */
      mmapSize?: number;
    }
  | { type: "postgres"; connectionString: string; schema?: string }
) & {
  /**
   * 洋葱包裹点：装配层决定要不要在库外面套一层（观察 / 埋点 / 指标）。
   *
   * 不装就原样返回——开关归装配，不归这个函数。
   */
  readonly decorate?: (database: Database) => Database;
  /**
   * 打开期的警告出口（漂移、离线迁移待办）：由装配接到日志面，不在这里 `console.warn`。
   *
   * 不给就静默——纯函数保持可测（判据自己收这批文本）。
   */
  readonly warn?: (message: string) => void;
};

/** 打开数据库、对齐结构、跑迁移、落 identity（连接、库身份、回填都在这一步）。 */
export async function openRdbBackend(config: BackendConfig): Promise<Backend> {
  const schema = config.type === "postgres" ? (config.schema ?? "public") : "";
  const actualPath =
    config.type === "sqlite" && config.path !== ":memory:" ? resolve(config.path) : undefined;
  if (actualPath !== undefined) {
    // 库文件与目录的权限：目录 0700（不改变已有目录的 mode），文件 0600（WAL / SHM 继承）。
    await mkdir(dirname(actualPath), { recursive: true, mode: 0o700 });
    try {
      // 独占创建：新建的文件固定 0600；已存在的文件保留它自己的 mode。
      const handle = await openFile(actualPath, "wx", 0o600);
      await handle.close();
      await chmod(actualPath, 0o600);
    } catch (error) {
      if (recordView(error)?.["code"] !== "EEXIST") throw error;
    }
  }
  const opened = await openRdbkitDatabase(
    config.type === "sqlite"
      ? {
          dialect: "sqlite",
          path: actualPath ?? config.path,
          ...(config.journalMode === undefined ? {} : { journalMode: config.journalMode }),
          // journal_mode 等校验通过后再切（拒绝旧库时不能改动它）。
          applyJournalMode: false,
          busyTimeout: config.busyTimeout ?? DEFAULT_BUSY_TIMEOUT_MS,
          cacheSizeKb: config.cacheSizeKb ?? DEFAULT_SQLITE_CACHE_SIZE_KB,
          mmapSize: config.mmapSize ?? DEFAULT_SQLITE_MMAP_SIZE,
        }
      : {
          dialect: "postgres",
          connectionString: config.connectionString,
          ...(config.schema === undefined ? {} : { schema: config.schema }),
          isolationLevel: "serializable",
        },
  );
  // 洋葱包裹：装配给了装饰器就套一层（迁移、读写、事务都经过它）。
  const database = config.decorate?.(opened) ?? opened;

  try {
    // 写事务按库身份串行由 rdbkit 承担（同进程同库共用一条队列），这里不再包一层。
    const inWrite = <T>(fn: (scoped: Database) => Promise<T>): Promise<T> =>
      database.transaction(fn);
    if (actualPath !== undefined) {
      // SQLite 自己创建 WAL / SHM / 回滚日志时用默认 mode（受 umask 影响），统一收成 0600。
      for (const suffix of ["-wal", "-shm", "-journal"]) {
        try {
          await chmod(`${actualPath}${suffix}`, 0o600);
        } catch {
          // 文件还没创建（未进入 WAL / 没有回滚日志）就跳过。
        }
      }
    }

    // 打标记、建表、迁移、回填、identity 是**一个事务**：任一步失败都不在库里留痕
    //（旧版本 / 别人的库被拒时，连表与版本戳都不该出现）。
    let storeId: string | undefined;
    await inWrite(async (scoped) => {
      // 库身份是事务的第一步：初始化失败时连身份戳也不留在库里。
      await claimLibrary(scoped, config);
      // **必须先于 `runMigrations`**：它的第一个动作是结构对齐，而 `t_attachment_refs` 换过归属形状——
      // 给旧表加 `f_event_id NOT NULL` 既没有合法默认值，旧库里同一附件又被多条事件引用（加完列立即撞唯一索引）。
      // 老形状就整表删掉（派生数据），新表交给结构对齐建，回填在迁移里做。
      if (await dropLegacyAttachmentRefs(scoped)) {
        config.warn?.("session-rdb: 附件引用索引改为按事件归属，旧表已删除，稍后按事件回填");
      }
      // 结构对齐由 `runMigrations` 自己做（它还多管迁移账本）：这里只取它交回的漂移。
      const { drift } = await runMigrations(scoped, {
        catalog,
        // 迁移全部在打开路径上跑，它们的 warn（合并了哪些文档 / 补了哪些 id）要接到日志面：
        // 对账会删掉重复文档，用户得在日志里看得到「搬了什么」。
        migrations: sessionMigrations(config.warn === undefined ? {} : { warn: config.warn }),
      });
      // 域表（`u_<unit>_<table>`）是打开域时按声明建的，不是结构漂移：判据是 `units` 里真有这个 unit。
      // 只按 `u_` 前缀排除会把「别人手工建的表」一起放过，所以这里读一次已声明的域名。
      // 漂移清单是迁移**之前**算的：收尾那条迁移会删掉 v3 旧表，已被删掉的表不该再报 orphan。
      const objects = new Set(await scoped.objectNames());
      warnManualDrift(
        drift.filter((entry) => objects.has(entry.table)),
        config.warn,
        await declaredUnitNames(scoped),
      );
      // 迁移全部由上面的 `runMigrations` 在打开事务里跑完——读路径假定表结构与派生数据已经是最终
      // 形状（workspace 的启动校验尤其如此）。升级后的第一次打开要等迁移跑完（大库分钟级），之后
      // 由账本跳过；中途失败则整条回滚、不记账，下次打开重试。
      // 结构对齐只「增」不删：定义之外、与某份保留索引等价的索引在这里收掉（历史版本的第二份索引）。
      // 每次打开都收敛（幂等）：它影响的是每次写事件的成本，不是一次性的结构升级。
      const dropped = await dropRedundantIndexes(scoped);
      if (dropped.length > 0) {
        config.warn?.(
          "session-rdb: 清理了 " +
            String(dropped.length) +
            " 个冗余索引（与表定义里的索引列重复）：" +
            dropped.join(", "),
        );
      }
      // 打开期同样分批：不分批时这一条 `INSERT … SELECT` 会在大库上把启动阻塞几十秒（同步驱动）。
      // 这里不给 `onBatch`：启动期没有 HTTP 在等，分批的意义是「别一条语句扫全表」，不是让出。
      await backfillUsageTables(scoped, { batchSize: USAGE_BACKFILL_BATCH });

      const state = persistenceState.table(scoped);
      await state.insertIgnore({ f_singleton: 1, f_store_id: randomUUID() }, ["f_singleton"]);
      for await (const row of state.select({ storeId: state.f_store_id })) storeId = row.storeId;
    });
    if (storeId === undefined || storeId.length === 0) {
      throw new SessionStoreError(
        "SESSION_STORAGE_INCOMPATIBLE",
        "session database has no valid store identity",
      );
    }
    if (config.type === "sqlite") {
      // 结构对齐成功后才切 journal_mode：被拒的库不能被改动。
      await database.setSqlitePragma("journal_mode", (config.journalMode ?? "wal").toLowerCase());
    }

    const storage = createStorageRepository({
      database,
      writeAtomically: (fn) => inWrite((scoped) => fn(scoped)),
    });
    const storeIdentity =
      config.type === "sqlite"
        ? actualPath === undefined
          ? `memory:store:${storeId}`
          : await fileIdentity(actualPath, storeId)
        : `${config.type}:${config.connectionString}:${schema}:store:${storeId}`;
    return new RdbBackend({
      kind: config.type,
      database,
      storage,
      readModel: createReadModel(database),
      storeIdentity,
    });
  } catch (error) {
    await database.close();
    throw error;
  }
}

// 结构漂移的消费口径：库里有、catalog 没有的表（orphan），以及改列类型 / 可空 / 默认值这类差异，
// **只报告不自动修**——记一条汇总 warn（列出表名 / 列名），不阻塞打开：DDL 的破坏性动作由人决定。
// 可自动修的漂移（索引重建 / 补唯一约束）在 `runMigrations` 里已经修好，不进这条 warn。
// 域表例外：`u_<unit>_<table>` 是运行期按域声明建的，那个 unit 在 `units` 里有行——它不是漂移。
function warnManualDrift(
  drift: readonly SchemaDrift[],
  warn: ((message: string) => void) | undefined,
  declaredUnits: readonly string[],
): void {
  const manual = drift.filter(
    (entry) =>
      entry.fix === "manual" &&
      !(entry.kind === "orphan" && isDomainTableName(entry.table, declaredUnits)),
  );
  if (manual.length === 0) return;
  warn?.(
    "session-rdb: 库结构与表定义有 " +
      String(manual.length) +
      " 处漂移，只报告不自动修（改列 / 删表由人决定）：" +
      manual.map((entry) => entry.detail).join("; "),
  );
}

/**
 * 介质上已声明过的域名（`units` 表的那些行）。
 *
 * 只给结构漂移的消费口径用：域表的名字里带着 unit，而「这个 unit 真的声明过」只有 `units` 说得清。
 * @param database - 当前执行面（打开时就是那个事务）。
 * @returns 域名清单（空库为空数组）。
 */
async function declaredUnitNames(database: Database): Promise<readonly string[]> {
  const units = storageUnits.table(database);
  const names: string[] = [];
  for await (const row of units.select({ name: units.column("name") })) names.push(row.name);
  return names;
}

/** 库文件身份：`file:dev:ino:birthtimeNs:store:<storeId>`（符号链接指向同一 inode 时身份相同）。 */
async function fileIdentity(path: string, storeId: string): Promise<string> {
  const identity = await stat(path, { bigint: true });
  return `file:${identity.dev}:${identity.ino}:${identity.birthtimeNs}:store:${storeId}`;
}

// 库身份：空库直接认领；旧 SQLite 认 DSHP，未标记的 PostgreSQL 只认完整的 v3 会话库。
//
// **认领不改写结构版本**：`3`（旧结构，可读、迁移待跑）与 `4`（已迁移）都由打开路径上的迁移推进
// （收尾那一步写 4），这里只判「读不读得动」，读得动就照常开。
// 为什么不在这里把「身份版本」提前升到 4：两个方言的
// 身份版本与结构版本是**同一格**（SQLite 的 `user_version`、PostgreSQL 的 schema 注释里那一位，见
// `zephyr-rdb` 的 `database/identity.ts`），提前升就等于提前宣布「已迁移」。
async function claimLibrary(database: Database, config: BackendConfig): Promise<number> {
  const identity: LibraryIdentity = { name: SESSION_LIBRARY_NAME, version: SCHEMA_VERSION };
  const where = config.type === "sqlite" ? config.path : (config.schema ?? "public");
  // 打开时读到的结构版本（新库 / 未认领的库是 0）：只用于兼容性判定与认领时还原。
  let structureVersion = 0;
  if (config.type === "sqlite") {
    // 结构版本不是库身份：没写过身份的库也可能带着一个我们不认识的结构版本。
    structureVersion = Number((await database.sqlitePragma("user_version")) ?? 0);
    if (structureVersion !== 0 && !isReadableSchemaVersion(structureVersion)) {
      throw new SessionStoreError(
        "SESSION_STORAGE_INCOMPATIBLE",
        "session database at " +
          where +
          " has schema version " +
          String(structureVersion) +
          ", incompatible with this build (readable: " +
          READABLE_SCHEMA_VERSIONS.join(", ") +
          ")",
      );
    }
  }
  const stored = await inspectIdentity(database);
  if (stored === "conflict") {
    throw new SessionStoreError(
      "SESSION_STORAGE_INCOMPATIBLE",
      "session database has a conflicting library marker",
    );
  }
  if (stored === undefined) {
    const kind =
      config.type === "postgres"
        ? await unmarkedSchema(database)
        : (await database.objectNames()).length === 0
          ? "empty"
          : "unknown";
    // 和带 v3 身份的库一样，只放行迁移；版本与身份由收尾一起写。
    if (kind === "v3" && isReadableSchemaVersion(3)) {
      // 二元键升级为包含软删位的三元键。按定义替换，旧键的物理名称不参与判断。
      await rebuildTable(database, sessionEvents);
      return 3;
    }
    if (kind !== "empty") {
      throw new SessionStoreError(
        "SESSION_STORAGE_INCOMPATIBLE",
        "session database at " + where + " has an unversioned schema or application identity",
      );
    }
    // 空库：认领（新库直接就是当前结构版本）。
    await database.writeIdentity(identity);
    return structureVersion;
  }
  // PostgreSQL 没有 `user_version`：结构版本就是身份注释里那一位。
  if (config.type === "postgres") structureVersion = stored.version;
  // 指纹按归一后的 32 位比：写入是有符号 int32，读回是无符号口径，两侧直接比会误判。
  const storedApplicationId = applicationIdOfFingerprint(stored.fingerprint);
  const storedKind = classifyStoredApplicationId(storedApplicationId);
  if (storedKind === "current" && stored.version === identity.version) return structureVersion;
  // 同一个库、更早但**可读**的结构版本（旧版本构建留下的库就是这一支）：照常打开，**一个字节都不写**；
  // 结构版本 4 由随后的迁移收尾写（`legacy-tables.ts`）。
  if (storedKind === "current" && isReadableSchemaVersion(stored.version)) return structureVersion;
  if (config.type === "sqlite") {
    // 本库更早版本写的旧身份：就地认领成当前指纹。结构版本保持打开时读到的那个值——
    // `writeIdentity` 在 SQLite 上会连 `user_version` 一起写，所以写完还原回去（认领不是「已迁移」）。
    // 排在版本 0 的判定之前：旧身份本来就不带结构版本，认它比「未认领」优先。
    if (storedKind === "legacy") {
      await database.writeIdentity(identity);
      // 只还原「已经带着结构版本」的库：`0` 是「还没写过」，那种库认领时一并写成当前版本才对
      // （它没有任何旧结构要迁）。
      if (structureVersion !== 0) await database.setSqlitePragma("user_version", structureVersion);
      return structureVersion;
    }
    if (stored.version === 0) {
      throw new SessionStoreError(
        "SESSION_STORAGE_INCOMPATIBLE",
        "session database at " + where + " has an unversioned schema or application identity",
      );
    }
    // 文案里的 id 按 int32 写：就是库浏览器 / PRAGMA application_id 直接读到的那个值。
    throw new SessionStoreError(
      "SESSION_STORAGE_INCOMPATIBLE",
      "session database at " +
        where +
        " has application id " +
        String(storedApplicationId | 0) +
        ", expected " +
        String(SESSION_PERSISTENCE_SQLITE_APPLICATION_ID),
    );
  }
  throw new SessionStoreError(
    "SESSION_STORAGE_INCOMPATIBLE",
    "session database at " +
      where +
      " has library identity " +
      stored.fingerprint +
      "@" +
      String(stored.version) +
      ", incompatible with this build (" +
      fingerprintHex(identity.name) +
      "@" +
      String(identity.version) +
      "; readable versions: " +
      READABLE_SCHEMA_VERSIONS.join(", ") +
      ")",
  );
}
