// 装配面的明确判据：`without(SandboxDefault)` + `without(FsSandbox)` 之后两个令牌由本包兑现。
//
// 三条判据各管一件事（都不是重复 `plugin.spec.ts`）：
// - 官方两行在位时（对照组）两个令牌是官方实现，装配也起得来——证明 `without` 确实换掉了东西；
// - 只剔掉一个实现时，另一个仍由官方兑现（`without` 按实现类定位，不误伤）；
// - 本包清单里每一行都能被 `without` 定位（装配面要能按需剔）。
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Fs } from "@morlay/dsh-fs/contract";
import { LocalFileSystem } from "@morlay/dsh-fs";
import { FsSandbox, LocalSandboxProvider, SandboxDefault } from "@morlay/dsh-sandbox";
import { Sandbox } from "@morlay/dsh-sandbox/contract";
import { SandboxFile } from "@morlay/configurable-sandbox/contract";
import {
  ConfigurableFileSystem,
  ConfigurableFsSandbox,
  ConfigurableSandbox,
  ConfigurableSandboxProvider,
  SandboxFileDefault,
  SandboxRulesDefault,
  SandboxRuntimeContexts,
  provideConfigurableSandbox,
} from "@morlay/configurable-sandbox";
import { bootstrapApplication, Logger, provide, without, type App } from "@morlay/zephyr";
import { AppEnv } from "@morlay/zephyr-app";
import { createTestingAppEnv } from "@morlay/zephyr-app/testing";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { policyOf } from "./support/policy.ts";
import { fakeSandboxFileOf } from "./support/fake-sandbox-file.ts";
import { RecordingLogger } from "./support/recording-logger.ts";

async function workspaceRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "configurable-sandbox-asm-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function boot(
  providers: Parameters<typeof bootstrapApplication>[0]["providers"],
): Promise<App> {
  const app = await bootstrapApplication({ providers, timeoutMs: 15_000 });
  onTestFinished(() => app.dispose().catch(() => undefined));
  return app;
}

// 「换成本包的实现」判在**受限命令行**上，不判类名：`fromCordis(契约, 上游类)` 发布的实例是上游实现类
// 的实例，装配清单里那一行（适配行）只是它的宿主——所以实例的类是 `ConfigurableSandboxProvider`，
// 不是行类 `ConfigurableSandbox`（行类只出现在清单与 `without(...)` 里）。
type ConfinePolicy = Parameters<Sandbox["confine"]>[1];

// 规则与 runner 一起给：`runnerCommand` 让 `confine` 直接用它、不探测平台链（用例不启子进程，
// 判据也不随宿主平台变）；`rw /cache` 是本包要追加进受限命令行的那一条。
const RULES_TOML = [
  'access = ["rw /cache"]',
  'runnerCommand = ["bwrap"]',
  'runnerFailureSignatures = ["bwrap: "]',
].join("\n");

/**
 * 装配后的 `sandbox` 上跑一次 `confine`。
 * @param app - 装配结果。
 * @param workspaceRootValue - 策略的工作区根。
 * @returns 受限命令行。
 */
async function confinedArgvOf(app: App, workspaceRootValue: string): Promise<readonly string[]> {
  const policy: ConfinePolicy = { mode: "workspace-write", workspaceRoot: workspaceRootValue };
  const { argv } = await app.get(Sandbox).confine(["true"], policy);
  return argv;
}

describe("装配面", () => {
  test("对照组：官方两行在位时两个令牌是官方实现", async () => {
    const app = await boot([
      ...policyOf(await workspaceRoot()),
      ...provide([SandboxDefault, FsSandbox])(),
    ]);

    expect(app.get(Sandbox)).toBeInstanceOf(LocalSandboxProvider);
    expect(app.get(Fs)).toBeInstanceOf(LocalFileSystem);
  });

  test("剔除官方两行 + 装本包：两个令牌换成本包的实现", async () => {
    const root = await workspaceRoot();
    const app = await boot([
      ...policyOf(root),
      { provide: AppEnv, useValue: createTestingAppEnv({ root }) },
      ...provide([SandboxDefault, FsSandbox])(without(SandboxDefault), without(FsSandbox)),
      fakeSandboxFileOf(RULES_TOML),
      ...provideConfigurableSandbox(without(SandboxFileDefault)),
    ]);

    expect(app.get(Sandbox)).toBeInstanceOf(ConfigurableSandboxProvider);
    expect(app.get(Fs)).toBeInstanceOf(ConfigurableFileSystem);
    // 类身份只能说「是本包的上游实现类」；规则真的进了受限命令行才算「本包兑现了这个令牌」：
    // 官方实现只给 runner profile，`--bind-try`（`rw` 那一条）只可能来自本包。
    expect((await confinedArgvOf(app, root)).join(" ")).toContain("--bind-try /cache /cache");
  });

  test("只剔一个：另一个仍由官方兑现（without 按实现类定位）", async () => {
    const root = await workspaceRoot();
    const app = await boot([
      ...policyOf(root),
      { provide: AppEnv, useValue: createTestingAppEnv({ root }) },
      ...provide([SandboxDefault, FsSandbox])(without(SandboxDefault)),
      fakeSandboxFileOf(undefined),
      ...provideConfigurableSandbox(without(SandboxFileDefault), without(ConfigurableFsSandbox)),
    ]);

    // 配置文件缺失 = 一条规则都没有：装配照旧起得来（空规则不阻断），令牌仍是本包实现。
    expect(app.get(Sandbox)).toBeInstanceOf(ConfigurableSandboxProvider);
    expect(app.get(Fs)).toBeInstanceOf(LocalFileSystem);
  });

  test("不带 feature 的 provideConfigurableSandbox() 也起得来（默认读面写 AppEnv.dataDir）", async () => {
    const dir = await workspaceRoot();
    // 数据根由 `AppEnv` 给：`SandboxFileDefault` 读 `<dataDir>/sandbox.toml`，不碰进程环境。
    const app = await boot([
      ...policyOf(dir),
      { provide: AppEnv, useValue: createTestingAppEnv({ root: dir }) },
      ...provide([SandboxDefault, FsSandbox])(without(SandboxDefault), without(FsSandbox)),
      ...provideConfigurableSandbox(),
    ]);

    expect(app.get(Sandbox)).toBeInstanceOf(ConfigurableSandboxProvider);
    expect(app.get(Fs)).toBeInstanceOf(ConfigurableFileSystem);
  });

  test("默认读面把 sandbox.toml 落在 AppEnv.dataDir 下，不是 ~/.dsh", async () => {
    const dir = await workspaceRoot();
    const app = await boot([
      ...policyOf(dir),
      { provide: AppEnv, useValue: createTestingAppEnv({ root: dir }) },
      ...provide([SandboxDefault, FsSandbox])(without(SandboxDefault), without(FsSandbox)),
      ...provideConfigurableSandbox(),
    ]);

    // 判据是**路径本身**，不是「文件被写了」：写对了地方才算数据根换过来了。
    expect(app.get(SandboxFile).path).toBe(join(dir, "sandbox.toml"));
    await app.get(SandboxFile).read();
    await expect(readFile(join(dir, "sandbox.toml"), "utf8")).resolves.toContain("rw /tmp");
  });

  test("运行期跳过（-- 路径此刻不存在）：点名告警一次，不静默、不刷屏", async () => {
    const root = await workspaceRoot();
    const missing = join(root, "missing");
    const toml = [
      `access = ["-- ${missing}"]`,
      'runnerCommand = ["bwrap"]',
      'runnerFailureSignatures = ["bwrap: "]',
    ].join("\n");
    const logger = new RecordingLogger();
    const app = await boot([
      ...policyOf(root),
      { provide: AppEnv, useValue: createTestingAppEnv({ root }) },
      { provide: Logger, useValue: logger },
      ...provide([SandboxDefault, FsSandbox])(without(SandboxDefault), without(FsSandbox)),
      fakeSandboxFileOf(toml),
      ...provideConfigurableSandbox(without(SandboxFileDefault)),
    ]);

    // 两次 confine 都是同一条规则：告警只该有一条（去重），但必须有。
    await confinedArgvOf(app, root);
    await confinedArgvOf(app, root);
    const hit = logger.warns.filter((line) => line.includes(missing));
    expect(hit).toHaveLength(1);
    expect(hit[0]).toContain("cannot apply");
    expect(hit[0]).toContain("does not exist");
  });

  test("运行期跳过（bwrap 下的设备 r-）：点名告警 read-only-device 原因并去重", async () => {
    const root = await workspaceRoot();
    const toml = [
      'access = ["r- /dev/kvm"]',
      'runnerCommand = ["bwrap"]',
      'runnerFailureSignatures = ["bwrap: "]',
    ].join("\n");
    const logger = new RecordingLogger();
    const app = await boot([
      ...policyOf(root),
      { provide: AppEnv, useValue: createTestingAppEnv({ root }) },
      { provide: Logger, useValue: logger },
      ...provide([SandboxDefault, FsSandbox])(without(SandboxDefault), without(FsSandbox)),
      fakeSandboxFileOf(toml),
      ...provideConfigurableSandbox(without(SandboxFileDefault)),
    ]);

    await confinedArgvOf(app, root);
    await confinedArgvOf(app, root);
    const hit = logger.warns.filter((line) => line.includes("/dev/kvm"));
    expect(hit).toHaveLength(1);
    expect(hit[0]).toContain("cannot apply");
    expect(hit[0]).toContain("nodev");
  });

  test("hostPid = true 在 workspace-write 与 read-only（含空 access）下均去掉 bwrap --unshare-pid", async () => {
    const root = await workspaceRoot();
    const toml = [
      "hostPid = true",
      'runnerCommand = ["bwrap", "--unshare-pid", "--proc", "/proc"]',
      'runnerFailureSignatures = ["bwrap: "]',
    ].join("\n");
    const app = await boot([
      ...policyOf(root),
      { provide: AppEnv, useValue: createTestingAppEnv({ root }) },
      ...provide([SandboxDefault, FsSandbox])(without(SandboxDefault), without(FsSandbox)),
      fakeSandboxFileOf(toml),
      ...provideConfigurableSandbox(without(SandboxFileDefault)),
    ]);

    for (const mode of ["workspace-write", "read-only"] as const) {
      const { argv } = await app
        .get(Sandbox)
        .confine(["echo", "--unshare-pid"], { mode, workspaceRoot: root });
      const sep = argv.indexOf("--");
      expect(argv.slice(0, sep)).not.toContain("--unshare-pid");
      expect(argv.slice(sep + 1)).toEqual(["echo", "--unshare-pid"]);
    }
  });

  test("hostPid 默认关闭：保留 bwrap 的 --unshare-pid", async () => {
    const root = await workspaceRoot();
    const toml = [
      'runnerCommand = ["bwrap", "--unshare-pid", "--proc", "/proc"]',
      'runnerFailureSignatures = ["bwrap: "]',
    ].join("\n");
    const app = await boot([
      ...policyOf(root),
      { provide: AppEnv, useValue: createTestingAppEnv({ root }) },
      ...provide([SandboxDefault, FsSandbox])(without(SandboxDefault), without(FsSandbox)),
      fakeSandboxFileOf(toml),
      ...provideConfigurableSandbox(without(SandboxFileDefault)),
    ]);

    const { argv } = await app
      .get(Sandbox)
      .confine(["true"], { mode: "workspace-write", workspaceRoot: root });
    expect(argv.slice(0, argv.indexOf("--"))).toContain("--unshare-pid");
  });

  test("本包清单里每一行都能被 without 定位（装配面按需剔）", () => {
    for (const impl of [
      SandboxFileDefault,
      SandboxRulesDefault,
      ConfigurableSandbox,
      ConfigurableFsSandbox,
      SandboxRuntimeContexts,
    ]) {
      expect(provideConfigurableSandbox(without(impl)).length).toBe(
        provideConfigurableSandbox().length - 1,
      );
    }
  });
});
