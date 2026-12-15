// `UiPermission` 的**装配闭环**：装上去之后，上游 client 行必须能读到
// `ctx.remote.permissionPresets`（它的 `PermissionCatalogDirectory` 构造里就调 `.catalog()`）。
//
// 实机上这条一直静默失败过：
//
//   ✗ ui-permission: Cannot read properties of undefined (reading 'catalog')
//
// 报错点漂到上游内部，看不出是「面没挂上」还是「`ctx.remote` 拿到的不是我们的实例」。
// 这条 spec 把它钉在装配面：装生产入口（`providePermissionUi()` 带客户端形态、装载行负责挂），断言
// `UiPermission` 能装配、且 `remote.permissionPresets.catalog` 真的能调到（宿主侧给个最小实现）。
//
// `$mount` 本身的行为（上游产物能不能被它吃下）由框架层 `zephyr-app` 的
// `remote-descriptor-portability.spec.ts` 守着，不在这一层重复。
import { inject, Injectable, without, type App } from "@morlay/zephyr";
import { provideClientConnection, RemoteClient, RemoteAccessClient } from "@morlay/zephyr-app/ui";
import {
  Connection,
  RemoteHandlers,
  RemoteHandlersDefault,
  provideRemoteGroups,
} from "@morlay/zephyr-app";
import { bootTwoSided, clientWithTransport, FakeConnectionHost } from "@morlay/zephyr-app/testing";
import { CommandUiClient } from "@morlay/dsh-command/contract";
import { provideSessionsStore } from "../sessions.provide.ts";
import { PermissionPresetsEndpointDefault } from "@morlay/dsh-permission/server";
import { PermissionPresets } from "@morlay/dsh-permission/contract";
import { describe, expect, test } from "@morlay/dsh-conversation/testing";
import { providePermissionUi } from "../permission-ui.provide.ts";
import { provideSettingHost } from "../setting-ui.provide.ts";
import { hasNamespaceMembers, namespaceOf } from "../remote-namespace.ts";
import {
  arrayFieldOf,
  booleanFieldOf,
  recordFieldOf,
  stringFieldOf,
} from "../../__tests__/support/wire.ts";

/** `permissionPresets` namespace 面里本 spec 用到的方法。 */
interface PermissionPresetsFace {
  catalog(): Promise<unknown>;
}
import { emptyStream } from "@morlay/zephyr-app/testing";
import { LocaleDefault, provideUi, ShortcutsDefault } from "@morlay/zephyr-ui/ui";
import { Locale, ShortcutsClient } from "@morlay/zephyr-ui/contract";

/**
 * 宿主侧的会话端点：本 spec 只看 `ui-permission` 的装配，目录里「没有会话」就够（空 `items`）。
 *
 * 走的是**真 wire**（`clientWithTransport` 的 `LocalRemote` 接到这张路由表上），不是替身；
 * 之前这里是一份 `FakeSessions extends SessionController`（106 行、伪造整个本域契约），
 * 于是 `SessionControllerDefault` 的语义一次都没跑过——见 `.agents/standards/HOW_TO_VERIFY.md`。
 */
@Injectable()
class HostSessionEndpoints {
  private readonly handlers = inject(RemoteHandlers);

  onInit(): void {
    this.handlers.register("session/list", async () => ({ items: [] }));
    // 投影与会话生命周期都会开这条流：宿主没推帧，按 `signal` 收尾即可。
    this.handlers.registerStream("session/control", (_args, signal) => emptyStream(signal));
  }
}

/**
 * 装 client 链 + 权限的浏览器半（宿主侧只给 `permissionPresets` 那条端点，够 `catalog` 用）。
 * 生命周期由 `bootTwoSided` 自己收（`onTestFinished`）。
 * @returns 前端 app（被测面）。
 */
async function boot(): Promise<App> {
  // 两套装配两个 ctx：host 只有「端点 + 路由表」，client 只有 UI 链，LocalRemote 是唯一的桥。
  const two = await bootTwoSided({
    createHost: () => [
      {
        provide: PermissionPresets,
        useFactory: () => ({
          catalog: () => ({
            options: [
              { value: "read-only", name: "read-only" },
              { value: "workspace-write", name: "workspace-write" },
              { value: "danger-full-access", name: "danger-full-access" },
            ],
            defaultOptions: [
              { value: "read-only", name: "read-only" },
              { value: "workspace-write", name: "workspace-write" },
              { value: "danger-full-access", name: "danger-full-access" },
            ],
            defaultPreset: "workspace-write",
          }),
        }),
      },
      RemoteHandlersDefault,
      PermissionPresetsEndpointDefault,
      ...provideRemoteGroups(),
      // 会话目录的宿主应答（空目录）：客户端的真 store 首拉走这条路。
      HostSessionEndpoints,
    ],
    createClient: (host) =>
      clientWithTransport(host, [
        // 本 spec 用假的 `Locale` / `ShortcutsClient`：让位给提供者（真行去掉）。
        ...provideUi(without(LocaleDefault), without(ShortcutsDefault)),
        // `configForms` 与 `settings` 面都由设置入口行给（生产清单同一个函数）：
        // 它带 `settings` 组的客户端形态，装载行照它挂 `remote.settings`；`UiPermission` 注入 `ConfigForms`，
        // 排序保证设置那一行在前。
        ...provideSettingHost(),
        ...provideClientConnection(),
        // 上游浏览器行按 `ctx.connection` 严格读：把浏览器面按那个名字发布。
        // 装了 upload 行：它构造期往**宿主**连接登记路由，所以宿主面也要有。
        { provide: Connection, useFactory: () => new FakeConnectionHost() },
        // 真会话目录（本域契约的真实现）：之前的 `FakeSessions` 把它的语义整个替掉了。
        ...provideSessionsStore(),
        // 命令 UI：本 spec 的判据是权限行自己的装配与两条 face，命令面板不在被测面内。
        // 这里给一个**真契约**的空面（不是 `undefined`：上游分支会读 `decorate` / `dismiss`）。
        {
          provide: CommandUiClient,
          useFactory: () => ({
            register: () => () => {},
            decorate: () => () => {},
            dismiss: () => {},
          }),
        },
        { provide: RemoteAccessClient, useFactory: () => ({ can: () => true }) },
        {
          provide: Locale,
          useFactory: () => ({
            register: () => () => {},
            subscribe: () => () => {},
            bind: () => (key: string) => key,
          }),
        },
        {
          provide: ShortcutsClient,
          useFactory: () => ({
            catalog: { getSnapshot: () => [], subscribe: () => () => {} },
            register: () => () => {},
          }),
        },

        // 被测面：权限的浏览器半。
        ...providePermissionUi(),
      ]),
  });
  // 诊断：host 装配里到底有没有路由表（拿不到说明装配把这一行跳过了）。
  if (two.host.tryGet(RemoteHandlers) === undefined) {
    throw new Error("host 装配缺少 RemoteHandlers：清单里没有 RemoteHandlersDefault 这一行");
  }
  if (two.client === undefined) throw new Error("client 没装上");
  return two.client;
}

describe("UiPermission 的装配", () => {
  test(
    "装配成功能读到 `remote.permissionPresets.catalog`（上游 client 行构造期就调它）",
    { timeout: 20_000 },
    async () => {
      const app = await boot();
      // `$mount` 之后命名空间必须在：上游 `PermissionCatalogDirectory` 的构造里直接读它。
      const remote = app.get(RemoteClient);
      expect(
        namespaceOf(remote, "permissionPresets"),
        "`$mount` 之后 remote.permissionPresets 必须存在",
      ).toBeDefined();
      const face = namespaceOf(remote, "permissionPresets");
      if (!hasNamespaceMembers<PermissionPresetsFace>(face, ["catalog"])) {
        throw new Error("remote.permissionPresets 面缺 `catalog`：`$mount` 没跑？");
      }
      const result: unknown = await face.catalog();
      expect(booleanFieldOf(result, "ok")).toBe(true);
      expect(
        (arrayFieldOf(recordFieldOf(result, "value"), "options") ?? []).map((option) =>
          stringFieldOf(option, "value"),
        ),
      ).toEqual(["read-only", "workspace-write", "danger-full-access"]);
    },
  );

  test("两条 face 都跟着 `$mount` 就位（摊平后不能丢任何一条）", { timeout: 20_000 }, async () => {
    const app = await boot();
    const remote = app.get(RemoteClient);
    // 装配没抛错本身也是一条判据：`fromCordis` 会逐条核对 `'remote.permissionPresets'` /
    // `'remote.settings'`，缺一个当场失败。
    expect(namespaceOf(remote, "permissionPresets")).toBeDefined();
    // `settings` 组由同一条装配里的 `SettingsHost` 挂（不在 `UiPermission` 里重复挂）。
    expect(
      namespaceOf(remote, "settings"),
      "`settings` 组要有唯一的挂载者（SettingsHost）",
    ).toBeDefined();
  });
});
