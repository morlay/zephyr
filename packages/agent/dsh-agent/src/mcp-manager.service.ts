// MCP 服务器管理器：上游 `McpServerManager` 经 `fromCordis` 接管。
//
// `mcp` 命名空间（`servers` 字典：设置页「连接器」组的自定义 MCP 服务器）由 `@Setting` 声明；
// schema 就是上游 `McpServerManager.Config`。插件/装配行注册的服务器走 `ctx.mcpManager.register`。
//
// 上游以 **default 导出** 这个类（没有同名 named 导出）：用命名空间导入取 `default`，
// 静态 `Config` 也从那个值上读（`import X from` 取成员会撞 lint 的 no-named-as-default-member）。
import * as McpManagerModule from "@deepseek-ai/dsh-mcp-manager";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { SettingDeclaration as Setting, settingRow } from "@morlay/dsh-setting";
import { McpManager, Tools } from "@morlay/dsh-agent/contract";

const McpServerManager = McpManagerModule.default;

/**
 * 上游的构造面（只保留构造签名）。
 *
 * 上游实例上有一个 `private mount`，与适配行的 `mount(ctx, config, deps)` 同名——`fromCordis` 的
 * `AdaptedRow & UpstreamInstance<U>` 交叉成 `never`（TS2509）。适配行只需要「能 `new` 的构造面」，
 * 实例类型从契约 `McpManager` 来，所以这里收窄成一个不带实例成员的构造函数类型。
 */
const Upstream: new (ctx: never, config: never) => object = McpServerManager;

@Injectable()
@Setting({ ns: "mcp", config: McpServerManager.Config })
export class McpManagerDefault extends settingRow(
  fromCordis(McpManager, Upstream, {
    deps: { tools: Tools },
  }),
) {}
