// 系统提示词的**两个约定小节名**（`值`）与它们的类型对齐守卫。
//
// 为什么住这里：生成器只产 `SystemPrompt` 那个契约类（`contract/system-prompt.contract.ts`）与它的
// 上游类型转出，**不产值**——这两个字符串是我们自己声明的（上游按它匹配/覆盖某一节，值必须逐字相同，
// 但转出上游的 const 会把上游运行期拖进契约面）。漂移由下面的类型对齐守卫当场拦。
import type { AssertTrue } from "@morlay/zephyr-app/ui";

/** 约定小节：人格前缀（系统提示词里那一节的 key）。 */
export const PERSONA_PREFIX_SECTION = "deployment:persona-prefix";
/** 约定小节：人格后缀（系统提示词里那一节的 key）。 */
export const PERSONA_SUFFIX_SECTION = "deployment:persona-suffix";
/** 前缀小节名的类型（`typeof PERSONA_PREFIX_SECTION`）。 */
export type PersonaPrefixSection = typeof PERSONA_PREFIX_SECTION;
/** 后缀小节名的类型（`typeof PERSONA_SUFFIX_SECTION`）。 */
export type PersonaSuffixSection = typeof PERSONA_SUFFIX_SECTION;

/** 严格相等（`Equal<A, B>` 为 `true` 当且仅当两边类型完全一致）。 */
type Equal<Left, Right> =
  (<T>() => T extends Left ? 1 : 2) extends <T>() => T extends Right ? 1 : 2 ? true : false;

// 类型对齐守卫：上游改了字面量（或改名）就在编译期红。用 `typeof import(…)` 取上游那个 const 的类型——
// 这是**纯类型**写法，不建运行期绑定（`import type` 取不到 const 的 `typeof`）。
type _PersonaPrefixAligned = AssertTrue<
  Equal<
    typeof PERSONA_PREFIX_SECTION,
    (typeof import("@deepseek-ai/dsh-system-prompt"))["PERSONA_PREFIX_SECTION"]
  >
>;
type _PersonaSuffixAligned = AssertTrue<
  Equal<
    typeof PERSONA_SUFFIX_SECTION,
    (typeof import("@deepseek-ai/dsh-system-prompt"))["PERSONA_SUFFIX_SECTION"]
  >
>;
