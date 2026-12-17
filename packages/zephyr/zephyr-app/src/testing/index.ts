// 测试专用出口（`@morlay/zephyr-app/testing`）：只给**测试**用，不进主出口。
//
// 这里包含实现（`*Default`）与内部工具——测试要能直接搭装配、看内部机制。
// 生产代码**不许**从这里取：那是 `@morlay/zephyr-app`（契约 + 装配函数）或 `@morlay/zephyr-app/ui`。
//
// **显式清单**（不用 `export *`）：多个域 index 有同名符号，`export *` 互相遮蔽后
// 有的名字在装配期变成 `undefined`。清单 = 测试实际用到的那些（`grep` 生成，不手写猜测）。
export { ApiGatewayDefault } from "../api-gateway.service.ts";
export { provideApiGateway } from "../api-gateway.provide.ts";
export { ApiRouterDefault } from "../api/api-router.service.ts";
export { provideApiGroups } from "../api/provide.ts";
export { RemoteGroupsHost } from "../remote-groups.host.ts";
export { provideRemoteGroups } from "../remote-groups.provide.ts";
export { RemoteGroupsClient } from "../ui/remote-groups.client.ts";
export { provideClientRemoteGroups } from "../ui/remote-groups.client.ts";
export { provideMuxServer } from "../api-gateway.provide.ts";
export { AppEnv, type AppEnvValues } from "@morlay/zephyr-app/contract";
export { AppEnvDefault } from "../app-env.service.ts";
export { provideAppEnv } from "../app-env.provide.ts";
export { provideConnection } from "../connection.provide.ts";
export { provideRemoteAccess } from "../remote-access.provide.ts";
export { provideTypert } from "../typert.provide.ts";
export { configureWebStartup, provideWeb } from "../web.provide.ts";
export { WebServer } from "@morlay/zephyr-app/contract";
export { WebServerDefault } from "../web-server.service.ts";
export { WebStartup } from "@morlay/zephyr-app/contract";
export { WebStartupDefault } from "../web-startup.service.ts";
export { WebRuntimeService } from "../web-runtime.service.ts";
export { mountBundleAlone, type AloneGap, type AloneReport } from "./bundle-alone.ts";
export { mountUpstreamRemote, type UpstreamRemoteHost, type WireCall } from "./upstream-remote.ts";
export { mountFullApp, type FullApp, type MountFullAppOptions } from "./full-app.ts";
export { LocalRemote, type LocalRemoteFaces, type StreamOpener } from "./local-remote.ts";
export { provideLocalRemote } from "./provide.ts";
export { LocalTransportDefault, provideLocalTransport } from "./local-transport.ts";
// mock 宿主（wire 那一端的应答表 + useTransport 的换装行）：
// 替的是接缝**外侧**（socket / 宿主），`Remote` 的语义照真跑。跨包复用（dsh-conversation / dsh-command…），
// 所以家在这里而不是某个域的 `__tests__`。判据见 `.agents/standards/HOW_TO_VERIFY.md`。
export {
  MockHost,
  MockHostTransport,
  controlStreams,
  emptyStream,
  type MockHandlers,
  type MockStreams,
  type MockTransport,
} from "./mock-host.ts";
export { CredentialsInMemory } from "./credentials-in-memory.ts";
// 最小装配的通用 absent scope（L1 不再静默兜底，见红线④）。
export { AbsentScope, absentScopeAdapter, provideAbsentScope } from "@morlay/zephyr-ui/testing";
export { FakeConnectionHost, type RegisteredFetchRoute } from "./connection-host.fake.ts";
export { RemoteDefault } from "../ui/remote.service.ts";
export { publishingTo } from "./publish-service-name.ts";
export {
  createTestingAppEnv,
  describe,
  expect,
  test,
  TestingAppEnv,
  type AppEnvCleanup,
  type AppEnvFixture,
  type AppEnvFixtures,
  type TestingAppEnvOptions,
} from "./fixtures.ts";
export {
  bootTwoSided,
  clientWithTransport,
  hostInvokerOf,
  hostStreamOpenerOf,
  type TwoSided,
  type TwoSidedBoot,
  type TwoSidedHooks,
} from "./two-sided.ts";
