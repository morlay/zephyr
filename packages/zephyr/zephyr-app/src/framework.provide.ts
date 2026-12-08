// **宿主面的一条入口**：web → connection → typert → remote-access → api-gateway → remote-groups → mux → logger。
//
// 为什么要有它：这 8 条的顺序是**事实**（谁依赖谁、谁必须在谁之后），原来写成装配面里 8 行手拼 +
// 注释维持顺序（`apps/zephyr-custom` 的 `frameworkProviders()`）——每个装配面都要抄一遍，抄错的表现是
// 「端点一个都不在表里」这种运行期空实现。顺序属于框架层，不该由消费方记。
//
// **细粒度入口仍然保留**：测试常只要 `provideApiGateway()`（纯 wire 面，不必拉端口），
// 或只要 `provideMuxServer()`（要端口的那一份）。这份清单只是把「全都要，且顺序对」这件事说一次。
//
// 部署值不在这里：`provideAppEnv` 要启动器给的数据根/装配根，由装配面 `configure` 后自己装。
import { provide } from "@morlay/zephyr";
import { provideApiGateway, provideMuxServer } from "./api-gateway.provide.ts";
import { provideConnection } from "./connection.provide.ts";
import { provideLoggerExporter } from "./logger-exporter.provide.ts";
import { provideRemoteAccess } from "./remote-access.provide.ts";
import { provideRemoteGroups } from "./remote-groups.provide.ts";
import { provideTypert } from "./typert.provide.ts";
import { provideWeb } from "./web.provide.ts";

export const provideFrameworkHost = provide([
  ...provideWeb(),
  ...provideConnection(),
  ...provideTypert(),
  ...provideRemoteAccess(),
  ...provideApiGateway(),
  // remote 组的宿主半：读全部 `@RemoteGroup` 声明，逐个登记执行面（`RemoteHandlers`）。
  // 没有它，自研组一个端点都不在表里（浏览器调全是「没有实现」）。
  ...provideRemoteGroups(),
  // `/api/remote.mux` 的 upgrade：上游 gateway 不再自己注册（两份并存时先注册的先赢）。
  ...provideMuxServer(),
  ...provideLoggerExporter(),
]);
