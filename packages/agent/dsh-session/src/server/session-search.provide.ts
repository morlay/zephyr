import { provide } from "@morlay/zephyr";
import { SessionSearchSqlite } from "@morlay/dsh-session";

/** 会话全文检索（sqlite）：默认配置在实现类里（不预热索引），装配面可 `configure` 覆盖。 */
export const provideSessionSearchSqlite = provide([SessionSearchSqlite]);
