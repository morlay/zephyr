import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { bootstrapApplication, configure } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { onTestFinished } from "vitest";

import { BUNDLER_REV } from "@morlay/zephyr-dev/testing";

import { FederationDefault } from "@morlay/zephyr-dev/testing";
import { AppEnv } from "@morlay/zephyr-app";
import { createTestingAppEnv } from "@morlay/zephyr-app/testing";

/**
 * 桩用的响应面：`serve` 只读这四格（`writeHead` / `end` / `headersSent` / `on`）。
 */
interface ResponseStub {
  writeHead(code: number, headers?: Record<string, string>): unknown;
  end(chunk?: string | Buffer): unknown;
  headersSent: boolean;
  writableEnded: boolean;
  on(event: string): unknown;
}

/**
 * 判据：这个桩能当 `ServerResponse` 交给 `serve`（那几格都在）。
 *
 * 类型面上 `ServerResponse` 有 60 多个成员，桩只有被测代码真正用到的那几格——判据只能查「在不在」，
 * 这也是本文件唯一的桥（桩与真类型之间的那一步写在函数里，而不是调用点的 `as unknown as`）。
 * @param value - 桩。
 * @returns 能不能当响应用。
 */
function isResponseStub(value: unknown): value is ServerResponse {
  if (typeof value !== "object" || value === null) return false;
  return ["writeHead", "end", "on"].every((name) => typeof Reflect.get(value, name) === "function");
}

/**
 * 判据：这个桩能当 `IncomingMessage` 交给 `serve`（`method` / `url` / `headers` 在）。
 * @param value - 桩。
 * @returns 能不能当请求用。
 */
function isRequestStub(value: unknown): value is IncomingMessage {
  if (typeof value !== "object" || value === null) return false;
  return typeof Reflect.get(value, "method") === "string" && "url" in value;
}

/**
 * 桩 → `ServerResponse`。
 * @param value - 桩。
 * @returns 同一个对象（按响应看）。
 * @throws 它缺 `writeHead` / `end` / `on`。
 */
function responseOf(value: ResponseStub): ServerResponse {
  if (!isResponseStub(value)) throw new TypeError("[spec] 响应桩缺 writeHead / end / on");
  return value;
}

/**
 * 桩 → `IncomingMessage`。
 * @param value - 桩。
 * @returns 同一个对象（按请求看）。
 * @throws 它不像请求。
 */
function requestOf(value: {
  method: string;
  url: string;
  headers: Record<string, string>;
}): IncomingMessage {
  if (!isRequestStub(value)) throw new TypeError("[spec] 请求桩缺 method / url");
  return value;
}
/** 最小 res 桩：记录状态码、content-type 与 body（Buffer 也要接）。 */
function stubResponse(): {
  res: ServerResponse;
  status: () => number;
  headers: () => Record<string, string>;
  body: () => string;
} {
  let status = 0;
  let body = "";
  let headers: Record<string, string> = {};
  const res: ResponseStub = {
    writeHead(code: number, h?: Record<string, string>) {
      status = code;
      headers = h ?? {};
      return res;
    },
    end(chunk?: string | Buffer) {
      if (typeof chunk === "string") body = chunk;
      else if (chunk !== undefined) body = chunk.toString("utf8");
    },
    headersSent: false,
    writableEnded: false,
    on() {
      return res;
    },
  };
  return { res: responseOf(res), status: () => status, headers: () => headers, body: () => body };
}

const request = requestOf({ method: "GET", url: "/", headers: {} });

/** 直接往缓存里摆一份产物 + 清单（模拟 `bundlePackage` 的输出），验证路由的服务面。 */
async function seedPackage(cache: string, key: string): Promise<void> {
  // 命名空间 + 形态：联邦产物落在 `<cacheDir>/client-modules/<nodeEnv>` 下
  // （见 `AppEnv.cacheDirOf` 与 `FederationDefault.cacheRoot`；这里的装配是缺省的 development）。
  const dir = join(cache, "client-modules", "development", key);
  await mkdir(join(dir, "assets"), { recursive: true });
  await writeFile(join(dir, "client.js"), "export const ok = 1;\n", "utf8");
  await writeFile(join(dir, "assets", "logo-abc.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await writeFile(
    join(dir, ".files.json"),
    JSON.stringify({
      rev: "test",
      files: {
        client: `${key}/client.js`,
        "assets/logo-abc.png": `${key}/assets/logo-abc.png`,
      },
    }),
    "utf8",
  );
}

/** fixtures 根（`fixture-row` / `fixture-cjs` 等假包住在这里）。 */
const FIXTURES = new URL("./fixtures/", import.meta.url).pathname;

/**
 * 每个用例一份装配 + 一份缓存（路由服务面与产物形态同源；用完随用例卸）。
 * @param options - 形态（缺省 development）与共用缓存根（缺省每条用例一个新目录）。
 * @returns 装配面与它的缓存根。
 */
async function federationOf(
  options: { readonly root?: string; readonly nodeEnv?: "development" | "production" } = {},
): Promise<{ federation: FederationDefault; cache: string }> {
  const root = options.root ?? (await mkdtemp(join(tmpdir(), "dsh-fed-")));
  if (options.root === undefined) onTestFinished(() => rm(root, { recursive: true, force: true }));
  // 装配根与起始目录都指仓库里的 fixtures；数据根与缓存是本用例的临时目录。
  const appEnv = createTestingAppEnv({
    root,
    profileDir: FIXTURES,
    workingDirectory: FIXTURES,
  });
  // 形态走树里的那行配置（`FederationDefault` 的 `nodeEnv`），不是 serve 的入参。
  const rows =
    options.nodeEnv === undefined
      ? [FederationDefault]
      : configure(FederationDefault, { nodeEnv: options.nodeEnv }).apply([FederationDefault]);
  const app = await bootstrapApplication({
    providers: [{ provide: AppEnv, useValue: appEnv }, ...rows],
  });
  onTestFinished(() => app.dispose());
  return { federation: app.get(FederationDefault), cache: appEnv.cacheDir };
}

describe("FederationDefault.serve", () => {
  test("行包命中：200 + JS MIME + 可读的 JS（构建产物按清单键回给浏览器）", async () => {
    const { federation } = await federationOf();
    const { res, status, headers, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/fixture-row@2.0.0/client.js",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status()).toBe(200);
    expect(headers()["content-type"]).toContain("text/javascript");
    // 出口产物文件名固定、URL 的 `?v=` 不含内容指纹：不能 immutable，否则源码改了浏览器仍用旧模块。
    expect(headers()["cache-control"]).toBe("no-cache");
    expect(headers()["etag"]).toBeDefined();
    // 产物由 `bundlePackage` 实时构建（预置的 `rev` 对不上真实指纹），断言"确实是 fixture 的 JS 产物"即可。
    expect(body()).toContain("fixture-row");
    expect(body()).toContain("export");
  });

  test("出口产物：ETag 对得上回 304，不带正文", async () => {
    const { federation } = await federationOf();
    const first = stubResponse();
    await federation.serve("/_zephyr/@modules/fixture-row@2.0.0/client.js", request, first.res);
    expect(first.status()).toBe(200);
    const etag = first.headers()["etag"];
    expect(etag).toBeDefined();
    const second = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/fixture-row@2.0.0/client.js",
      requestOf({ method: "GET", url: "/", headers: { "if-none-match": etag ?? "" } }),
      second.res,
    );
    expect(handled).toBe(true);
    expect(second.status()).toBe(304);
    expect(second.body()).toBe("");
  });

  test("三方 CJS 命中：子路径被转成 ESM（jsxDEV 可见）", async () => {
    const { federation } = await federationOf();
    const { res, status, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/fixture-cjs@1.0.0/jsx-dev-runtime.js",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status()).toBe(200);
    expect(body()).toContain("jsxDEV");
  });

  test("包根解析不到：带上下文的错（不是静默 404）", async () => {
    const { federation } = await federationOf();
    // 404 说的是「文件不存在」，而这里是「构建期写了一条地址、运行期没有基准能解释它」：
    // 正文要点名地址与解析基准，否则排查的人会去翻产物目录。
    const { res, status, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/ghost-pkg@1.0.0/index.js",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status()).toBe(500);
    expect(body()).toContain("federation-miss:");
    expect(body()).toContain("ghost-pkg@1.0.0/index.js");
    expect(body()).toContain("解析不到包根");
  });

  test("资产：按扩展名给 MIME 且长缓存", async () => {
    const { federation, cache: fedCache } = await federationOf();
    // 摆在最后：这一步只按清单服务文件、不触发构建，但会覆盖同一 key 的 `.files.json`。
    await seedPackage(fedCache, "fixture-row@2.0.0");
    const { res, status, headers } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/fixture-row@2.0.0/assets/logo-abc.png",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status()).toBe(200);
    expect(headers()["content-type"]).toBe("image/png");
    expect(headers()["cache-control"]).toContain("immutable");
  });
  test("CJS 子路径：shim/with-selector 的具名导出可见（cjsShimOf 在真实路径生效）", async () => {
    const { federation } = await federationOf();
    const { res, status, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/usync-fixture@1.0.0/shim/with-selector.js",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status()).toBe(200);
    expect(body()).toContain("useSyncExternalStoreWithSelector");
  });
  test("CSS 子路径出口：brand-font.css 走联邦地址可服务（不是 404）", async () => {
    const { federation } = await federationOf();
    const { res, status, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/css-fixture@1.0.0/brand-font.css",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status()).toBe(200);
    expect(body()).toContain("--brand-font");
  });
  test("出口名与某个包同名时按 exports 解析：拿到的是那份语法，不是同名包的字节", async () => {
    const { federation } = await federationOf();
    // 现场：`@shikijs/langs` 的出口名 `typescript` 与 npm 包 `typescript` 同名。按**包名**解析会拿到
    // 整份 TS 编译器（默认导出是它的 `module.exports`，没有 `scopeName`），shiki 在构造 Registry 时炸
    // `Cannot read properties of undefined (reading 'split')`；出口 → 入口只能按 `exports` 解析。
    const { res, status, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/langs-fixture@1.0.0/typescript.js",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status()).toBe(200);
    expect(body(), "是那份语法模块").toContain("source.ts");
    expect(body(), "不是同名包的字节").not.toContain("TYPESCRIPT-COMPILER");
  });

  test("缓存命中也重放包根表：运行期按名拼的出口现场构建，不是 404", async () => {
    const { federation, cache: fedCache } = await federationOf();
    // 现场：`@shikijs/langs/toml` 只出现在**运行期拼出来的地址**里（源码面没有静态 import），
    // 而那个包在 pnpm 严格布局下不在应用自己的 node_modules 里——本会话没构建过它时，
    // 包根表只能从上一轮产物清单（`.files.json` 的 `resolved`）里重放出来。
    const root = join(FIXTURES, "packages", "consumer", "node_modules", "runtime-langs-fixture");
    const dir = join(fedCache, "client-modules", "development", "fixture-consumer@1.0.0");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "index.js"), "export const ok = 1;\n", "utf8");
    await writeFile(
      join(dir, ".files.json"),
      JSON.stringify({
        // 规则世代对得上（只有它可比：包根未知时 `expectedRev` 是 undefined）。
        rev: `${BUNDLER_REV}:fixture`,
        files: { index: "fixture-consumer@1.0.0/index.js" },
        resolved: [["runtime-langs-fixture", "1.0.0", root]],
      }),
      "utf8",
    );
    // 先命中一次缓存（这一步应当把 `resolved` 重放进包根表）。
    const warm = stubResponse();
    await federation.serve("/_zephyr/@modules/fixture-consumer@1.0.0/index.js", request, warm.res);
    expect(warm.status()).toBe(200);
    // 再取那个「运行期按名」的出口：必须现场构建出来。
    const { res, status, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/runtime-langs-fixture@1.0.0/toml.js",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status(), "不是 404（unresolved entry）").toBe(200);
    expect(body()).toContain("source.toml");
  });

  test("冷请求：按 Node 的解析规则从应用根找到包根（普通 node_modules 布局）", async () => {
    const { federation } = await federationOf();
    // 现场：`@shikijs/langs/toml.js` 这种「运行期按名拼」的地址，冷请求（本会话没建过任何产物）
    // 没有引用方、也没有上一轮清单的 `resolved`——唯一能用的解析基准是应用清单，且只走 Node 的
    // 解析（不猜包管理器布局）。这条不预热、直接取，判的是 cold 就是 200。
    const { res, status, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/runtime-langs@1.0.0/toml.js",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status(), "冷请求不是 404（unresolved entry）").toBe(200);
    expect(body()).toContain("source.toml");
  });

  test("无 exports 的包子路径：shim/with-selector 落到文件而不是主入口", async () => {
    const { federation } = await federationOf();
    const { res, status, body } = stubResponse();
    const handled = await federation.serve(
      "/_zephyr/@modules/usync-plain-fixture@1.7.0/shim/with-selector.js",
      request,
      res,
    );
    expect(handled).toBe(true);
    expect(status()).toBe(200);
    expect(body()).toContain("useSyncExternalStoreWithSelector");
    expect(body()).not.toContain("main entry point is not supported");
  });

  test("缓存按形态分目录：production 与 development 的产物共存、互不覆盖", async () => {
    // 同一份缓存根上的两棵树（dev 形态 / build 与打包形态）：URL 一样，物理落盘各在自己的目录里。
    // 共用一个目录时会互相踩：build 之后 dev 读到 production 那份产物，页面模块要 `jsxDEV` 而它按
    // `process.env.NODE_ENV` 选的是 production 实现（`jsxDEV` 是 `undefined`）→ 整页白屏。
    const root = await mkdtemp(join(tmpdir(), "dsh-fed-env-"));
    onTestFinished(() => rm(root, { recursive: true, force: true }));
    const dev = await federationOf({ root, nodeEnv: "development" });
    const prod = await federationOf({ root, nodeEnv: "production" });

    const devFirst = stubResponse();
    await dev.federation.serve(
      "/_zephyr/@modules/fixture-row@2.0.0/client.js",
      request,
      devFirst.res,
    );
    expect(devFirst.status()).toBe(200);
    const prodFirst = stubResponse();
    await prod.federation.serve(
      "/_zephyr/@modules/fixture-row@2.0.0/client.js",
      request,
      prodFirst.res,
    );
    expect(prodFirst.status()).toBe(200);

    const revOf = async (nodeEnv: string): Promise<string> => {
      const raw = await readFile(
        join(dev.cache, "client-modules", nodeEnv, "fixture-row@2.0.0", ".files.json"),
        "utf8",
      );
      const manifest: unknown = JSON.parse(raw);
      const rev =
        typeof manifest === "object" && manifest !== null
          ? Reflect.get(manifest, "rev")
          : undefined;
      return typeof rev === "string" ? rev : "";
    };
    expect(await revOf("development"), "development 那份的指纹带 development").toContain(
      ":development:",
    );
    expect(await revOf("production"), "production 那份的指纹带 production").toContain(
      ":production:",
    );

    // production 那次构建没踩掉 development 的产物：dev 再取一次照样 200。
    const devAgain = stubResponse();
    await dev.federation.serve(
      "/_zephyr/@modules/fixture-row@2.0.0/client.js",
      request,
      devAgain.res,
    );
    expect(devAgain.status()).toBe(200);
  });
});
