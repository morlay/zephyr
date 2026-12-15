// 判据：**真机浏览器半清单装得起来**（`appClientProviders()` 被 boot 过）。
//
// 为什么必须有这条：装配层的清单判据里只有「清单不撞名」（`assembly-duplicates.spec.ts`，只算名字、不 boot）。
// 于是 task-25 那类**装配序**缺陷（依赖令牌没归一 → 消费者排到提供者之前 → `sidebarRightTabs 未初始化`）
// 在测试里全绿、上真机即崩 —— 因为从来没有一处真的把这份清单装起来过。
//
// 判的是什么、不判什么：
// - **判**：清单能装配、每一行的 `onInit` 都跑完（`rows` 全 `started`）、关键面在装配后可用、能干净卸载；
// - **不判**：渲染出什么（渲染归 `render.smoke.spec.dom.ts` 与各域组件 spec）、界面行为、真宿主往返。
//
// **boot 两次**是「干净卸载」的判据形态：`provide` 严格（同名再注册直接抛），第一次没撤销干净，
// 第二次装配就会撞名。所以第二次成功 = 第一次真的放掉了它注册的一切。
import { describe, expect, test } from "@morlay/zephyr/testing";
import {
  bootstrapApplication,
  Debugger as DebuggerToken,
  type App,
  type ProviderEntry,
} from "@morlay/zephyr";
import { RemoteClient } from "@morlay/zephyr-app/ui";
import { appClientProviders } from "../client.provide.ts";
import { ConfigForms, SidebarRightTabs, Slots } from "@morlay/zephyr-ui/contract";

/**
 * 一条清单条目提供的实现类名（没有可读名字的条目给空串）。
 * @param entry - 清单条目。
 * @returns 实现类名。
 */
function implNameOf(entry: ProviderEntry): string {
  const impl: unknown =
    typeof entry === "function" ? entry : "provide" in entry ? entry.provide : undefined;
  return typeof impl === "function" ? impl.name : "";
}

/**
 * 那个面上有没有这个函数（面是普通对象或 Proxy，只按属性读）。
 * @param face - `remote.<组>` 的读数（可能缺失）。
 * @param method - 方法名。
 * @returns 是函数为 `true`。
 */
function probeHasMethod(face: unknown, method: string): boolean {
  if (typeof face !== "object" || face === null) return false;
  return typeof Reflect.get(face, method) === "function";
}

/**
 * 判据：值是不是可读对象的记录面（只用来避断言，不做形状校验）。
 * @param value - 候选值。
 * @returns 是对象为 `true`。
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * 一个位置条目的 `inject` 面（无会话分支：不带参数调一次）。
 *
 * 调的是**注册项自己的函数**，所以拿到的是渲染器会拿到的那一份面（`runInject` 的第一条分支）。
 * @param entry - `slots.entries(...)` 的一项。
 * @returns 面；条目没有 `inject` 时 `undefined`。
 */
function injectFaceOf(entry: unknown): Record<string, unknown> | undefined {
  if (!isRecord(entry)) return undefined;
  const inject = Reflect.get(entry, "inject");
  if (typeof inject !== "function") return undefined;
  const face: unknown = Reflect.apply(inject, entry, [undefined]);
  return isRecord(face) ? face : undefined;
}

/**
 * 一条装配后的服务（按 cordis 名字读；根 ctx 上是不要求 inject 声明的读口）。
 * @param app - 装配结果。
 * @param name - 服务名。
 * @returns 服务值，可能 `undefined`。
 */
function serviceOf(app: App, name: string): unknown {
  return Reflect.get(app.ctx, name);
}

/**
 * 装一次真机清单，跑完所有 `onInit`，然后卸载。
 * @param label - 第几次（诊断用）。
 * @returns 装配后的行数、失败行、右栏页签 kind、cordis 服务名、`configForms` 的实现类名、
 * `remote.directoryPicker` 上挂到的方法（选文件夹那条路的面）、
 * `conversation` 服务上在的控制器成员，以及 composer bar 注入面里**不是对象**的 hook 名。
 */
async function bootOnce(
  label: string,
  options: { readonly probePicker?: boolean } = {},
): Promise<{
  readonly rows: number;
  readonly failed: string[];
  readonly tabKinds: readonly string[];
  readonly names: readonly string[];
  readonly formsClass: string;
  readonly pickerMethods: readonly string[];
  readonly controllerMembers: readonly string[];
  readonly hasComposer: boolean;
  readonly badComposerHooks: readonly string[];
}> {
  const base = appClientProviders();
  let app: App | undefined;
  try {
    app = await bootstrapApplication({ providers: base, timeoutMs: 120_000 });
  } catch (error) {
    // 装配中途抛时行名不在 message 里（抛的是行自己的错误）：把「第几次」补进去，红的时候能定位。
    throw new Error(
      `${label} 次装配失败：${error instanceof Error ? error.message : String(error)}`,
      {
        cause: error,
      },
    );
  }
  const snapshot = app.get(DebuggerToken).diagnostics();
  const failed = snapshot.rows
    .filter((row) => row.state === "failed")
    .map((row) => `${row.name}：${row.reason ?? "(无原因)"}`);
  // 关键面：这就是 task-25 的崩溃点 —— `sidebarRightTabs` 的行 `onInit` 没跑时 `face` 会抛。
  // 装配「成功」但这一句抛，说明 onInit 序列里还有靠后置状态侥幸活着的一行。
  expect(
    () => app.get(SidebarRightTabs).entries(),
    "sidebarRightTabs 面在装配后必须可用",
  ).not.toThrow();
  // 装配**结果**面：右栏页签 kind、cordis 服务名、`configForms` 的实现类。
  const tabs = app.get(SidebarRightTabs).entries();
  const forms = app.get(ConfigForms);
  const formsClass = Object.getPrototypeOf(forms).constructor.name;
  // `remote.<组>` 的面挂在 `RemoteClient` 实例上（`$mount` 之后才有）：探针固定读三个方法，
  // 不靠属性枚举（面对象的可枚举性属于实现细节）。
  const picker: unknown =
    options.probePicker === true
      ? Reflect.get(app.get(RemoteClient), "directoryPicker")
      : undefined;
  const pickerMethods = ["pick", "list", "createDirectory"].filter((method) =>
    probeHasMethod(picker, method),
  );
  // `conversation` 这个名字上必须是**上游控制器**：契约成员之外还读 `fileUploads`（composer 的 inject
  // 把它当 observable 源）与 `createDrafts`（拖入文件那条路）。少一个，下游拿到的是 `undefined`。
  const conversation: unknown = serviceOf(app, "conversation");
  const controllerMembers = isRecord(conversation)
    ? ["send", "cancel", "fileUploads", "createDrafts"].filter(
        (member) => conversation[member] !== undefined,
      )
    : [];
  // composer bar 的注入面：hook 里出现非对象值 = 渲染器把它当 WeakMap key（真机是
  // `Invalid value used as weak map key`）。
  const composer = app.get(Slots).entries("conversation.composer.bar")[0];
  const composerFace = injectFaceOf(composer);
  const composerHooks = composerFace === undefined ? undefined : composerFace["hooks"];
  const badComposerHooks = isRecord(composerHooks)
    ? Object.entries(composerHooks)
        .filter(([, source]) => !isRecord(source))
        .map(([hook]) => hook)
    : [];
  await app.dispose();
  return {
    rows: snapshot.rows.length,
    failed,
    tabKinds: tabs.map((entry) => entry.kind),
    names: snapshot.names,
    formsClass,
    pickerMethods,
    controllerMembers,
    hasComposer: composer !== undefined,
    badComposerHooks,
  };
}

describe("真机浏览器半清单（appClientProviders）", () => {
  test("装得起来：所有行 onInit 跑完、关键面可用、能干净卸载", async () => {
    const first = await bootOnce("第 1");
    expect(first.failed, `装配失败的行：\n${first.failed.join("\n")}`).toEqual([]);
    // 清单有近百行：远小于它说明中间有行被跳过（`hosted` 命中 / 空条目），那不是「装全了」。
    expect(first.rows).toBeGreaterThan(50);
  }, 180_000);

  test("装第二次也成功：第一次 dispose 真的撤销了它注册的一切", async () => {
    const second = await bootOnce("第 2");
    expect(second.failed, `装配失败的行：\n${second.failed.join("\n")}`).toEqual([]);
  }, 180_000);

  // 上游实验包 timeline 的浏览器半**随本部署装配**：右栏有任务树页签（宿主半提供 `remote.timeline` 那一面）。
  test("timeline 的页签随本部署装配", async () => {
    const booted = await bootOnce("有 timeline");
    expect(booted.failed, `装配失败的行：\n${booted.failed.join("\n")}`).toEqual([]);
    expect(booted.tabKinds).toContain("timeline");
    expect(booted.rows).toBeGreaterThan(50);
  }, 180_000);

  // 判据：`remote.directoryPicker` 那面挂上了 —— 上游 `ui-workspace` 的「选择文件夹」直接读它
  // （`pickDirectory()` → `directoryPicker.pick()`）；没人挂时是 `undefined.pick`，点一下就是
  // `Cannot read properties of undefined (reading 'pick')`。
  test("directoryPicker 的客户端面挂上了（选文件夹的三个方法都在）", async () => {
    const booted = await bootOnce("有 directoryPicker", { probePicker: true });
    expect(booted.failed, `装配失败的行：\n${booted.failed.join("\n")}`).toEqual([]);
    expect(booted.pickerMethods).toEqual(["pick", "list", "createDirectory"]);
  }, 180_000);

  // 判据：**不装插件市场页**（本部署故意没有）：清单里不许有，装起来的行里也不许有。
  test("不装 ui-plugin-manager：清单零命中、服务零命中", async () => {
    const pluginManagerRows = appClientProviders()
      .map((entry) => implNameOf(entry))
      .filter((name) => /plugin.?manager/i.test(name));
    expect(pluginManagerRows, "清单里不该有插件市场页的行").toEqual([]);
    const booted = await bootOnce("无插件市场");
    expect(booted.names.filter((name) => /plugin.?manager/i.test(name))).toEqual([]);
  }, 180_000);

  // 判据：`conversation` 上是**上游控制器**（`send` / `cancel` / `fileUploads` / `createDrafts` 都在）。
  //
  // 咬的是「按同名再立一条契约行」那一类装配缺陷：契约行的服务名与上游相同（`conversation`），装配器在
  // **构造期**就 `provide` 它，于是上游控制器 `super(ctx, "conversation")` 抛
  // `service "conversation" has been registered`、整行 fiber 失败，而这个名字上只剩一张窄面。
  // 真机表现：composer 的 inject 读到 `fileUploads: undefined`，渲染器把它当 WeakMap key →
  // `Invalid value used as weak map key`（报在 `scoped-slots.tsx`，离装配点很远）。
  test("conversation 是上游控制器：composer 的注入面里没有非对象的 hook", async () => {
    const booted = await bootOnce("conversation");
    expect(booted.failed, `装配失败的行：\n${booted.failed.join("\n")}`).toEqual([]);
    expect(
      booted.controllerMembers,
      "conversation 服务缺控制器成员：名字被别的行占了，或 ui-conversation 那一行没装起来",
    ).toEqual(["send", "cancel", "fileUploads", "createDrafts"]);
    expect(
      booted.hasComposer,
      "conversation.composer.bar 没注册：ui-conversation 那一行的 apply 没跑",
    ).toBe(true);
    expect(
      booted.badComposerHooks,
      "composer bar 的注入面里有非对象 hook：渲染器会把它当 WeakMap key",
    ).toEqual([]);
  }, 180_000);

  // 判据：`configForms` 必须是上游真实现，不是我们的占位实现 —— 占位的 `get()` 会抛。
  test("configForms 是上游真实现（不是占位 ConfigFormsDefault）", async () => {
    const booted = await bootOnce("configForms");
    expect(booted.formsClass).toBe("ConfigForms");
  }, 180_000);
});
