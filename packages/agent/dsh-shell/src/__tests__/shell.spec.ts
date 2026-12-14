/**
 * shell 域的真装配：`provideShellServer()` 装的是**上游 shell 环境注册表**（`ShellEnv`）与宿主终端行。
 *
 * 本包**不提供** `Shell` 的实现：那个契约由沙箱域的行（`BashSandbox`）兑现，这里只声明。
 * 这条边界是本文件的第一条用例——执行器一旦被误装进基础清单，两个域就会在同一个 scope 上争一个令牌。
 *
 * **子进程运行时不在这里**：上游 `@deepseek-ai/dsh-subprocess` 是独立包，本仓对应 `@morlay/dsh-subprocess`
 * （它的用例在那边）。shell 是「用什么 shell 跑」，subprocess 是「怎么起进程」。
 *
 * 其余用例走真实现：环境注册表真做登记 / 枚举 / 冲突检测 / 注销。
 */
import type { DshEnvironmentKey } from "@deepseek-ai/dsh-shell";
import { bootstrapApplication, type App } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { Shell, ShellEnv } from "../contract/index.ts";
import { ShellEnvDefault } from "../index.ts";
import { provideShellServer } from "../server/index.ts";
import { TerminalDefault } from "../server/terminal.service.ts";
import { without } from "@morlay/zephyr";

/** 起本域的基础装配（只装环境行：终端那行要沙箱策略与工作目录，不在这里）。 */
async function boot(): Promise<App> {
  const app = await bootstrapApplication({
    providers: [...provideShellServer(without(TerminalDefault))],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return app;
}

/** 一个最小贡献者：只声明一个 `DSH_*` 键，取值为空。 */
function contributor(name: string, key: string, description: string) {
  return {
    name,
    variables: { [key]: { description } } as Readonly<
      Record<DshEnvironmentKey, { description: string }>
    >,
    resolve: () => ({}) as Readonly<Partial<Record<DshEnvironmentKey, string>>>,
  };
}

describe("shell 域的基础装配", () => {
  test("`provideShellServer()` 装环境行与终端行（子进程运行时不在这里）", () => {
    expect(provideShellServer()).toEqual([ShellEnvDefault, TerminalDefault]);
  });

  test("`Shell` 在本包只有声明：装配入口里没有它", () => {
    expect(provideShellServer()).not.toContain(Shell);
    // 契约是纯声明：原型上没有自己的方法实现（实现由沙箱域的行给）。
    expect(Object.getOwnPropertyNames(Shell.prototype)).toEqual(["constructor"]);
  });
});

describe("shell 环境注册表（`ShellEnv`）", () => {
  test("登记后出现在枚举里，注销后消失", { timeout: 20_000 }, async () => {
    const app = await boot();
    const shellEnv = app.get(ShellEnv);

    const dispose = shellEnv.register(
      contributor("dsh-spec-alpha", "DSH_SPEC_ALPHA", "测试用的环境事实"),
    );
    expect(shellEnv.list()).toContainEqual({
      contributor: "dsh-spec-alpha",
      key: "DSH_SPEC_ALPHA",
      description: "测试用的环境事实",
    });

    dispose();
    expect(shellEnv.list().filter((entry) => entry.contributor === "dsh-spec-alpha")).toEqual([]);
  });

  test("同名贡献者重复登记直接抛错", { timeout: 20_000 }, async () => {
    const app = await boot();
    const shellEnv = app.get(ShellEnv);

    shellEnv.register(contributor("dsh-spec-dup", "DSH_SPEC_DUP_1", "第一个"));
    expect(() =>
      shellEnv.register(contributor("dsh-spec-dup", "DSH_SPEC_DUP_2", "第二个")),
    ).toThrow(/already registered/);
  });

  test("一个键被两个贡献者声明直接抛错（报出谁是 owner）", { timeout: 20_000 }, async () => {
    const app = await boot();
    const shellEnv = app.get(ShellEnv);

    shellEnv.register(contributor("dsh-spec-owner", "DSH_SPEC_SHARED", "先占"));
    expect(() =>
      shellEnv.register(contributor("dsh-spec-rival", "DSH_SPEC_SHARED", "后来")),
    ).toThrow(/already owned by contributor "dsh-spec-owner"/);
  });

  test("保留键不许被贡献者占用", { timeout: 20_000 }, async () => {
    const app = await boot();
    await expect(
      Promise.resolve().then(() =>
        app.get(ShellEnv).register(contributor("dsh-spec-reserved", "DSH_HOME", "想抢内置键")),
      ),
    ).rejects.toThrow(/reserved key/);
  });
});
