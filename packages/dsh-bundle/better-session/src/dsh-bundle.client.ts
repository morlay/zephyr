// client 行（dsh 的浏览器半）：与宿主侧同一条装配形状，只是挂在 client ctx 上。
import { bootstrapApplication, type Context, type ProviderEntry } from "@morlay/zephyr";
import {
  provideClientConnection,
  provideClientRemoteGroups,
  provideRemoteTransport,
} from "@morlay/zephyr-app/ui";
import { provideBetterSessionUi } from "@morlay/session-rdb/ui";
import { SlotRegistrarDefault } from "@morlay/zephyr-ui/ui";

/**
 * 客户端装配清单：**传输（我们自己的）** + 本 bundle 的业务行。
 *
 * 判据（`src/__tests__/self-sufficiency.spec.ts`）直接 boot 这一份——测试与发布线装的是同一个东西。
 * @returns 清单。
 */
export const clientProviders = (): readonly ProviderEntry[] => [
  ...provideClientConnection(),
  ...provideRemoteTransport(),
  // 最小机制面：本 bundle 的座位/注册式贡献要 `SlotRegistrar`。原版 dsh 只装 bundle 自己不装 `provideUi()`，
  // 所以这一行由 bundle 自带（上层装配里同实现类由 `hosted()` 择一，不重复注册）。
  SlotRegistrarDefault,
  // 组的挂载归装载行：本 bundle 的业务行（`*EndpointClient`）只声明自己那一组，不各自 `$mount`。
  ...provideClientRemoteGroups(),
  ...provideBetterSessionUi(),
];

export const name = "ui-session-rdb";

// `inject` 手写：浏览器上下文里能等到的只有**上游 client 行发布的服务**（宿主装了哪些行只有运行时知道，
// 这里推不出来）。两件事不要混：`package.json` 的 `dsh.client.inject` 是包名与模块加载顺序，
// 这一份是 cordis 服务注入、fiber 的激活顺序——留空就会在宿主的上游行之前 apply，预检报「没有提供者」。
// 只列**本 bundle 之外**的服务：`clientProviders()` 自己装的那些（`client-connection` / `remote-transport`）
// 写进来 = 等自己，永远不会激活。
export const inject: readonly string[] = [
  // 上游 `dsh-client-locale`：`ctx.provide("locale", …)`（`client/locale/src/client/index.ts`）。
  "locale",
  // 上游 `api-session-controller` 的 client 半：`rootCtx.reflect.provide("sessions", this)`（`sessions/service.ts`）。
  // `SessionEditorStore` 按我们的 `SessionController` 令牌要它——令牌名与上游服务名一致，才等得到。
  "sessions",
  // 上游 `ui-renderer` 的槽注册表：`super(ctx, "slots")`（`client/registry.ts`）。
  "slots",
  // 上游 `ui-workspace`：`super(ctx, "uiWorkspace")`（`client/navigation.ts`）。
  "uiWorkspace",
  // remote 组注册表（`RemoteClient` 契约，键名 `remote`）：本 bundle 的客户端行 `onInit` 里要 `$mount` 自己那一组，
  // 它由框架的 client chain（`provideClientRemote()`）提供——链没装时这一行不该先 apply。
  "remote",
];

export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const app = await bootstrapApplication({ providers: clientProviders(), ctx });
  return async () => {
    await app.dispose();
  };
}
