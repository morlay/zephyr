import { provide } from "@morlay/zephyr";
import { StorageDefault } from "./storage.service.ts";
import { StorageDomainDefault } from "./storage-domain.service.ts";

/**
 * 存储的**唯一装配入口**：hub + 域行。
 *
 * **后端不在这里**：`StorageJsonDefault`（内置 json）要求 `root`（或 `AppEnv.dataDir`），装上就要落盘；
 * 它是一行可选的集成，装配面直接把它放进清单（`configure(StorageJsonDefault, { root })`），
 * 不装它的部署（KV 域路由到 rdb 的那一类）也就不必剔。
 *
 * 后端的默认值交给 `StorageDomainDefault` 自己的构造期缺省（`json`）：这里**不写 defaults**，
 * 否则调用方的 `configure(StorageDomainDefault, { backend: "rdb" })` 会死在默认值后面。
 */
export const provideStorage = provide([StorageDefault, StorageDomainDefault]);
