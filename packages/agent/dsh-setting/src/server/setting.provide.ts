import { provide } from "@morlay/zephyr";
import { SettingEndpointDefault } from "./settings.endpoint.ts";
import { ModelsEndpointRow } from "./models.endpoint.ts";
import { SettingLoader } from "@morlay/dsh-setting";
import { SettingSchema } from "@morlay/zephyr-app";
import { SettingDefault, SettingDocumentDefault } from "@morlay/dsh-setting";

// setting 的装配面：**机制**（IO + 注册表 + 文档 + 端点）。
//
// LLM provider 行不在这里：它们是 agent 的装配（`@morlay/dsh-agent` 的 `provideLlmProviders`）。
//
// 别的模块的设置项不在这里：`ui-settings`（开发者工具偏好）与 `ui-theme` 的 schema 由
// `@morlay/zephyr-ui` 注册，LLM API 扩展注册表在 `@morlay/dsh-agent`——它们各自用自己的装配函数。
export const provideSetting = provide([
  // IO（读一次 / 串行落盘）与各 namespace 的配置 schema 注册表。
  SettingLoader,
  SettingSchema,
  // 配置文档（`<dataDir>/settings.toml`）。
  SettingDefault,
  // 整份文档的读口（本仓自造的契约，红线④）：桥接上面那份文档，消费方是端点 / `@Setting` / `dsh-permission`。
  SettingDocumentDefault,
  // 配置文档的 wire 面（`settings/*` 与 `credentials/*` 两组都在这份上游 descriptor 里，
  // 绑定归契约 `endpoint/settings.endpoint.ts`；这一行只声明「组名从契约继承」）。
  SettingEndpointDefault,
  // `models/*` 的 wire 面（同一份上游产物 `dsh-api-settings-controller` 的第三组）。本仓没有装那个上游
  // 控制器，所以这一行只做「有行 + 显式报错」：调 `models/catalog` 得到一条指名道姓的错误，
  // 而不是一个没人应答的 404（见 `models.endpoint.ts` 的 `face()`）。
  ModelsEndpointRow,
]);
