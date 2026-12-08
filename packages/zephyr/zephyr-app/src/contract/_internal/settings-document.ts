// 配置文档的**整份读口**：`<dataDir>/settings.toml` 里那份用户层（只含相对「schema 默认 ⊕ 装配层」的差异）。
//
// **不是上游投影**（框架层红线④）：上游 `SettingsForms` 的服务面上没有这个成员。上游的等价物是
// `describe({ redactSecrets: true })` 里的 `user` 字段——那一份**已脱敏**，而落盘、回写与 `@Setting` 的启动读口要的是
// 明文（密钥只写不读），所以拿不到。它因此独立成一个不带上游名的 `@Injectable`（派生名
// `zephyr-setting-document-source`），由 `dsh-setting` 的适配行 `SettingDocumentDefault` 桥接给
// `SettingDefault` 的**同一份**内存文档（文档的 owner 只有它一处）。
//
// 消费方：`settings/describe` 端点、`@Setting` 的 `settingRow` 模板、`dsh-permission`。
import { Injectable } from "@morlay/zephyr";
// 契约归属：本仓自造 —— 上游 `SettingsForms` 的服务面上没有这个成员（是另立的能力，不是投影）；出处见 ./index.ts 的对应那一条。

/**
 * 配置文档：命名空间 → 该命名空间的配置树。
 *
 * 键就是上游的命名空间名（`llm-deepseek` / `llm-pi-ai` …），值是可 JSON 化的任意结构。
 */
export type SettingDocument = Record<string, unknown>;

/** 一个命名空间的视图：`value` 是生效值，`revision` 每次写递增（客户端靠它判断视图旧不旧）。 */
export interface SettingNamespaceView {
  readonly ns: string;
  readonly value: unknown;
  /** 用户层里那一份（只含相对默认层 ⊕ 装配层 base 的差异）；没有就是缺省。 */
  readonly user?: unknown;
  readonly revision: number;
}

/** 整份配置文档的读口（上游没有这个成员，见文件头）。 */
@Injectable()
export abstract class SettingDocumentSource {
  /**
   * 当前的**用户层**（返回副本，调用方改它不影响落盘）。
   *
   * 每份命名空间里只有相对 `schema 默认 ⊕ 装配层` 的差异；生效值 = 那两层再合上它。
   * @returns 用户层文档。
   */
  abstract snapshot(): SettingDocument;
}
