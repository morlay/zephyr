// 工具调用身份的**品牌词汇**：类型、判据与铸造函数（契约面两端共用）。
//
// 为什么自声明而不是从上游转出：上游的铸造函数住在 `@deepseek-ai/dsh-llm` 包根，按值转出会把上游运行时
// 拖进契约面（契约面被 ui 与扩展层引用，一条上游值边就把上游运行时带进浏览器半）。类型那层只是
// `import type`，运行期零边——形态照 `dsh-session` 的会话品牌词汇（`_internal/session-identity.contract.ts`）。
// 谓词只返回 boolean（不带任何断言），铸造函数判过之后 TS 已经收窄，`return id` 不需要 `as`。
//
// **与生成物 `llm.brand.ts` 的关系**：同一个名字（`ToolCallId`）已经在 `_internal/` 自声明（类型 + 值），
// 生成器因此不再从上游重复转出它（`brandTakeoversOf`：契约面 `_internal/` 已声明同名就由它接管，否则同一个
// 出口两个同名导出——TS2308，或值遮蔽类型 TS2749）；其余五个品牌名照旧由 `llm.brand.ts` 转出。
import type { ToolCallId as ToolCallIdBrand } from "@deepseek-ai/dsh-llm/types";

/** 工具调用身份：品牌字符串（上游 `Branded<'ToolCallId'>`）。 */
export type ToolCallId = ToolCallIdBrand;

/**
 * 判据：值是不是一个工具调用身份。
 *
 * 上游的铸造是**恒等**（`brandString`：品牌只活在类型层），所以可判的只有载体类型。
 * @param value - 任意值。
 * @returns 是不是字符串。
 */
export function isToolCallId(value: unknown): value is ToolCallId {
  return typeof value === "string";
}

/**
 * 铸造一个工具调用身份（品牌铸造：恒等 + 一次载体判据，不改值）。
 * @param id - wire 上的裸字符串。
 * @returns 同一个字符串，带上品牌。
 * @throws 它不是字符串。
 */
export function ToolCallId(id: string): ToolCallId {
  if (!isToolCallId(id)) throw new TypeError("[dsh-agent] ToolCallId 要一个字符串");
  return id;
}
