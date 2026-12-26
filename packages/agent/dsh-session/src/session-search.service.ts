import SqliteSessionSearchEngine, {
  type Config as SqliteSearchConfig,
} from "@deepseek-ai/dsh-session-search-sqlite";
import { SessionSearch } from "@morlay/dsh-session/contract";
import { Injectable, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";

/** 默认配置：与上游 base bundle 的 `session-search-sqlite` 行同口径——不后台预热索引，索引文件落在缓存目录。 */
const DEFAULT_CONFIG: SqliteSearchConfig = { warmup: false };

/**
 * 行配置（清单条目的 `config`：外部形状 —— 缺省值由 `DEFAULT_CONFIG` 给，其余按键读）。
 * @param value - 行配置或缺省值。
 * @returns 本行的配置面。
 * @throws 它不是对象。
 */
function rowConfigOf(value: unknown): SqliteSearchConfig {
  if (!isConfigLike(value)) throw new TypeError("[session] 行配置不是对象");
  return value;
}

/**
 * 判据：值是配置面（`DEFAULT_CONFIG` 与 `configure` 的产物同形）。
 * @param value - 候选值。
 * @returns 能不能当配置用。
 */
function isConfigLike(value: unknown): value is SqliteSearchConfig {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

@Injectable()
export class SessionSearchSqlite extends fromCordis(SessionSearch, SqliteSessionSearchEngine) {
  /** 行配置（清单条目的 `config`，`configure` 可覆盖）：基类已接住，缺省用本文件的 `DEFAULT_CONFIG`。 */
  private get rowOptions(): SqliteSearchConfig {
    return rowConfigOf(this.rowConfig ?? DEFAULT_CONFIG);
  }

  // 上游 `SqliteSessionSearch` 不声明 `static inject`：持久化来源走 `ctx.inject(['sessionPersistence'], …)`
  // **延迟**绑定（服务可以先起、落盘后挂进来），缺它时检索报 `SESSION_SEARCH_SOURCE_UNAVAILABLE`。
  // 所以这行不写 deps：那个名字由 cordis store 里的 `sessionPersistence` 服务按上游原样给。
  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, this.rowOptions);
  }
}
