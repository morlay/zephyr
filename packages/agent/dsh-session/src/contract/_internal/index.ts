// **手写契约的转出口**（人维护，不在生成清单里）。
//
// 这里住的是生成器产不出来的四样东西：
//   - `session-format.contract.ts`：上游 `@deepseek-ai/dsh-session-format` 的**词汇**。那个包没有 Context
//     服务（`contextServices` 两侧皆空），投影不出契约类；它也不进 `DOMAINS`（「每条映射至少一个面」会判多余）。
//   - `session-identity.contract.ts`：会话品牌（`SessionId` / `SessionSeq` / `SessionLogOffset`）与格式版本。
//     上游这三个是**运行期值**，清单里 `hasBrandModule=false`，生成器没有品牌产物位；本仓在这里自写判据与铸造，
//     免得契约面收一条到上游运行时的边。
//   - `session-workspace.contract.ts`：会话归属到目录 / workspace 的**自有端口**。上游没有这个服务。
//   - `event-pair.ts`：`withEventType`（改事件的 type/data 对），上游没有对应函数。
//
// 末段四条是**上游 api 层的类型转出**：它们原先写在 `index.ts` 里（内联 `export type { … } from "…"`），
// 而 `index.ts` 是**整份重写**的（生成物清单 + 本目录的转出，见 `render.ts` 的 `renderIndex`）：
// 写在那份文件里的任何一行都活不过一次生成。搬到这里才活得过去。
export * from "./event-pair.ts";
export * from "./session-format.contract.ts";
export * from "./session-identity.contract.ts";
export * from "./session-vocabulary.contract.ts";
export * from "./session-workspace.contract.ts";
export type { Session } from "@deepseek-ai/dsh-session";
export type { default as SessionControllerPlugin } from "@deepseek-ai/dsh-api-session-controller";
export type {
  SkillEntry,
  SkillListRequest,
  SkillListValue,
} from "@deepseek-ai/dsh-api-session-controller/types";
