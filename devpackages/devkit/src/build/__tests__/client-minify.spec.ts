import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { bundleClientFactory } from "../cordis-client.ts";

// CJS 工厂产物的压缩（`minify` + `mangle.keepNames`）：判据不是「文件变小了」，而是
// **压过的字节仍能被执行、且类名还在** —— 类名是 `packages/zephyr/zephyr/src/token.ts:173`
// （`options.name ?? inherited?.name ?? serviceNameOf(target.name)`）的来源，`bootstrap.ts:742`
// 靠 `tokenNamed(impl.name)` 把它换回令牌。名字一丢，这条「按名字取令牌」的路就断了。

const PLUGIN_ID = "@local/devkit-minify-fixture";

// 夹具要同时证明三件事：装饰器（= `@Injectable`）跑得到、局部标识符真的被 mangle、注释真的被 compress 掉。
const FIXTURE_ENTRY = `
import { Injectable } from "@deepseek-ai/cordis";

// MINIFY_PROBE_COMMENT_MARKER：这条注释必须不出现在产物里（compress 生效的证据）。
const someVeryLongLocalIdentifier = 41;

// 与 token.ts 同形：服务名取自**类名**（\`target.name\`），不是显式名。
@Injectable()
class MinifyProbeService {
  readonly value = someVeryLongLocalIdentifier + 1;
}

export const answer = (): number => new MinifyProbeService().value;
export { MinifyProbeService };
`;

interface Registered {
  id: string;
  factory: (require: (id: string) => unknown) => Record<string, unknown>;
}

/** 建一份入口只有一行的夹具目录（用完删）。 */
async function fixtureOf(): Promise<string> {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "devkit-minify-")));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, "entry.ts"), FIXTURE_ENTRY);
  return directory;
}

/**
 * 在 `vm` 里执行注册脚本字节，取回 `__ModuleLoader__.load` 收到的条目。
 *
 * 桩只有一格：`load` 把条目收进数组——产物是 `window.__ModuleLoader__.load({ id, factory })` 形态，
 * 执行它不需要真的模块表，但**字节要真的跑**（语法错、banner/footer 被压坏都在这里现形）。
 */
function registrationsOf(code: string): Registered[] {
  const registered: Registered[] = [];
  const sandbox: Record<string, unknown> = {};
  sandbox["window"] = sandbox;
  sandbox["__ModuleLoader__"] = {
    load: (entry: Registered): void => {
      registered.push(entry);
    },
  };
  runInContext(code, createContext(sandbox), { filename: "client.cjs" });
  return registered;
}

describe("client bundle minify", () => {
  test("压过的字节仍能被加载：注册脚本执行一次 load，工厂拿回导出面", async () => {
    const directory = await fixtureOf();
    const code = await bundleClientFactory({ name: PLUGIN_ID, entry: join(directory, "entry.ts") });

    // `__ModuleLoader__` 桩：产物执行时必然调它一次，id 是插件名（模块表的键）。
    const registered = registrationsOf(code);
    expect(registered).toHaveLength(1);
    const entry = registered[0];
    if (entry === undefined) throw new Error("expected exactly 1 registration");
    expect(entry.id).toBe(PLUGIN_ID);
    expect(typeof entry.factory).toBe("function");

    // 外置说明符仍是 `require("…")`（没被 minify 顺手内联/改名）；工厂执行只认它。
    const asked: string[] = [];
    const exports = entry.factory((id: string) => {
      asked.push(id);
      // 装饰器替身：`@Injectable()` 只登记它拿到的类，返回值不改类本身。
      return { Injectable: () => (): void => {} };
    });
    expect(asked).toEqual(["@deepseek-ai/cordis"]);
    // 导出面的函数照常可用（mangle 不许改行为）。
    const answer = exports["answer"];
    if (typeof answer !== "function") throw new Error("expected an `answer` export");
    expect(answer()).toBe(42);
  });

  test("`keepNames` 钉住类名：`@Injectable` 类注册后 `name` 仍是原名", async () => {
    const directory = await fixtureOf();
    const code = await bundleClientFactory({ name: PLUGIN_ID, entry: join(directory, "entry.ts") });
    const entry = registrationsOf(code)[0];
    if (entry === undefined) throw new Error("expected exactly 1 registration");

    // 装饰器拿到的类 = 令牌表按名字建索引的那一格（`byName.set(meta.name, meta.token)`）。
    const decorated: unknown[] = [];
    entry.factory(() => ({
      Injectable:
        () =>
        (target: unknown): void => {
          decorated.push(target);
        },
    }));
    expect(decorated).toHaveLength(1);
    const service = decorated[0];
    if (typeof service !== "function") throw new Error("expected the decorated class");
    const name: string = service.name;
    // 压过之后类名被 mangle 成 `t` 这类单字母，就等于把「按名字取令牌」的路掐了。
    expect(name).toBe("MinifyProbeService");
    expect(name).toMatch(/^[A-Z]/u);
    expect(name).not.toMatch(/^[a-z]$/u);
    // 名字还认得回类本身：`tokenNamed(impl.name)` 那条路在压过的产物里仍然成立。
    expect(new Map<string, unknown>([[name, service]]).get("MinifyProbeService")).toBe(service);
  });

  test("`compress` 真的跑了：局部标识符被 mangle、注释与空白被去掉", async () => {
    const directory = await fixtureOf();
    const code = await bundleClientFactory({ name: PLUGIN_ID, entry: join(directory, "entry.ts") });

    // 标识符：源码里那串长名字一个都不该剩（`keepNames` 只钉函数/类名，变量照 mangle）。
    expect(code).not.toContain("someVeryLongLocalIdentifier");
    // 注释：夹具里那条 marker 注释必须消失（`codegen`/`compress` 不是只加了个 keepNames）。
    expect(code).not.toContain("MINIFY_PROBE_COMMENT_MARKER");
    // 空白：整份产物基本压成一行（banner/intro/footer 各段拼接处不出换行）。
    expect(code.split("\n").length).toBeLessThanOrEqual(3);
    // 但类名/函数名的字面量还在：这是 keepNames 与 mangle 并存的样子。
    expect(code).toContain("MinifyProbeService");
  });
});
