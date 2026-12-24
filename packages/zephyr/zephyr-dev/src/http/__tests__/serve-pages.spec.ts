/**
 * dev 的页面兜底与例外前缀：`/.well-known/` → 仓库路径 404 → `/@fs` node_modules 302 → 例外前缀（`/_zephyr` 交资产
 * （联邦与 vite 的 URL 空间）、`/api` 404）→ 末段带 `.` 的 404 → 其余 GET / HEAD 回页面骨架（`/index.html` 回页面）
 * → 非 GET/HEAD 404。页面骨架里的两个 script 都注入成 `/_zephyr/` 开头的绝对地址。
 *
 * 真 HTTP 请求驱动：资产与联邦用契约面替身（不起 vite），页面兜底与路由是真装配。
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootstrapApplication, configure, Injectable, type App } from "@morlay/zephyr";
import { onTestFinished } from "vitest";
import {
  ClientAssets,
  type ClientAssetsRequest,
  type ClientAssetsResponse,
} from "@morlay/zephyr-app";
import {
  AppEnvDefault,
  describe,
  expect,
  provideAppEnv,
  test,
  WebServer,
  WebServerDefault,
  WebStartup,
} from "@morlay/zephyr-app/testing";
import { Federation, type FederationConfig } from "../../federation/federation.contract.ts";
import { stripZephyrBase } from "@morlay/zephyr-dev/testing";
import { WebServe } from "../serve.contract.ts";
import { ServeDefault } from "../serve.service.ts";

@Injectable()
class Startup0 extends WebStartup {
  readonly values = { host: "127.0.0.1", port: 0, trustedHosts: [] };
}

/** 页面的 `index.html`：`type="module"` 的相对 src 是入口（真约定 `./app-boot.ts`），`</head>` 前面注入 HMR 客户端。 */
const INDEX_HTML = [
  "<!doctype html>",
  "<html>",
  "  <head>",
  '    <script type="module" src="./app-boot.ts"></script>',
  "  </head>",
  '  <body><div id="root"></div></body>',
  "</html>",
].join("\n");

/** 联邦地址（假联邦把所有裸说明符都解析到这一条）。 */
const FEDERATION_URL = "/_zephyr/@modules/demo@1.0.0/client.js";

/** 资产替身：vite 的 URL 空间（入站 strip 之后的 `/@` 前缀）由它接住，其余不归它；HMR 是挂着的。 */
@Injectable()
class FakeClientAssets extends ClientAssets {
  async serve(req: ClientAssetsRequest, res: ClientAssetsResponse): Promise<boolean> {
    // 真 vite 收到带 base 的地址、由它自己的 base 中间件剥掉（`serve-vite.ts` 的 `base: ZEPHYR_BASE`）。
    const url = stripZephyrBase(req.url ?? "");
    if (!url.startsWith("/@")) return false;
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end(`asset:${url}`);
    return true;
  }

  async transformHtml(html: string): Promise<string> {
    return html;
  }

  get hmr(): boolean {
    return true;
  }

  onServerSourceChange(): () => void {
    return () => {};
  }
}

/** 联邦替身：`depsUrl` 一律给同一条联邦地址（`/@fs` 下的 `node_modules` 路径 302 的目标）。 */
function federationOf(include: readonly string[]): Federation {
  const fake = new (class extends Federation {
    readonly config: FederationConfig = { dev: { include }, nodeEnv: "development" };

    async serve(): Promise<boolean> {
      return false;
    }

    async depsUrl(): Promise<string | undefined> {
      return FEDERATION_URL;
    }
  })();
  return fake;
}

/** 一份 dev 兜底的装配：`serve` 是页面兜底那一行，`base` 是访问基址。 */
interface DevServe {
  readonly serve: ServeDefault;
  readonly base: string;
}

/**
 * 起一份「真 `WebServer` + 真 `ServeDefault`」的装配（资产与联邦用替身，不起 vite）。
 * @returns 页面兜底行与访问基址（收尾由 `onTestFinished` 负责）。
 */
async function bootDevServe(include: readonly string[] = []): Promise<DevServe> {
  const profileDir = await mkdtemp(join(tmpdir(), "zephyr-dev-serve-pages-"));
  onTestFinished(() => rm(profileDir, { recursive: true, force: true }));
  await mkdir(join(profileDir, "src", "client"), { recursive: true });
  await writeFile(join(profileDir, "src", "client", "index.html"), INDEX_HTML, "utf8");

  const app: App = await bootstrapApplication({
    providers: [
      ...provideAppEnv(configure(AppEnvDefault, { profileDir, dataDir: join(profileDir, "data") })),
      Startup0,
      WebServerDefault,
      FakeClientAssets,
      { provide: Federation, useFactory: () => federationOf(include) },
      ServeDefault,
    ],
    timeoutMs: 10_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  const web = app.get(WebServer);
  const serve = app.get(WebServe);
  if (!(serve instanceof ServeDefault)) {
    throw new Error("[spec] `WebServe` 的实现不是 `ServeDefault`");
  }
  // dev 的接线行（`ClientModulesDefault`）就是这么挂的：fallback 交给页面兜底。
  web.registerFallback((req, res) => serve.handle(req, res));
  return { serve, base: `http://127.0.0.1:${String(web.port)}` };
}

/**
 * 请求一条路径。
 * @param base - 访问基址。
 * @param path - 请求路径。
 * @param method - 请求方法（缺省 GET）。
 * @returns 状态、location 头与正文。
 */
async function request(
  base: string,
  path: string,
  method = "GET",
): Promise<{ status: number; location: string | null; body: string }> {
  // `redirect: "manual"`：302（联邦转发）要读 location，不能被 fetch 自己跟过去。
  const response = await fetch(`${base}${path}`, { method, redirect: "manual" });
  return {
    status: response.status,
    location: response.headers.get("location"),
    body: await response.text(),
  };
}

describe("页面兜底与例外前缀（dev）", { timeout: 20_000 }, () => {
  test("任意页面地址回 200 骨架：两个 script 都以 `/_zephyr/` 开头（含 / 与 /index.html）", async () => {
    const { base } = await bootDevServe();
    for (const path of [
      "/",
      "/index.html",
      "/settings/models",
      "/conversations/abc",
      "/settings/models?tab=general",
    ]) {
      const reply = await request(base, path);
      expect(reply.status, `${path} 应回页面骨架`).toBe(200);
      // 入口是**绝对**地址：深链页面上相对的 `./app-boot.ts` 会被解析到 `/conversations/app-boot.ts`。
      expect(reply.body, `${path} 的入口要走 /_zephyr/@fs`).toContain('src="/_zephyr/@fs/');
      expect(reply.body, `${path} 的入口要指向页面入口本身`).toContain("/app-boot.ts");
      expect(reply.body, `${path} 不该再留相对的入口`).not.toContain("./app-boot.ts");
      expect(reply.body, `${path} 要注入 HMR 客户端`).toContain('src="/_zephyr/@vite/client"');
    }
  });

  test("例外前缀不走页面兜底：/_zephyr 交资产，/api 与 /_zephyr 404，/.well-known/ 204", async () => {
    const { base } = await bootDevServe();
    expect((await request(base, "/api/x")).status, "/api/x 不是页面").toBe(404);
    expect((await request(base, "/_zephyr/nowhere")).status, "/_zephyr 不是页面").toBe(404);
    expect((await request(base, "/.well-known/x")).status, "空应答").toBe(204);
    const prefixed = await request(base, "/_zephyr/@vite/client");
    expect(prefixed.status, "`/_zephyr/@vite/client` 交给 vite").toBe(200);
    expect(prefixed.body, "vite 收到的是 strip 之后的那份").toBe("asset:/@vite/client");
    const source = await request(base, "/_zephyr/@fs/tmp/a.ts");
    expect(source.status, "`/_zephyr/@fs/…` 交给 vite").toBe(200);
    expect(source.body).toBe("asset:/@fs/tmp/a.ts");
  });

  test("仓库路径 404 与 /@fs 下 node_modules 的 302 仍成立", async () => {
    const { base } = await bootDevServe();
    expect((await request(base, "/packages/x/src/a.ts")).status, "仓库路径 404").toBe(404);
    for (const path of [
      "/_zephyr/@fs/tmp/x/node_modules/demo/client.js",
      "/@fs/tmp/x/node_modules/demo/client.js",
    ]) {
      const reply = await request(base, path);
      expect(reply.status, `${path} 应 302 到联邦地址`).toBe(302);
      expect(reply.location, `${path} 应 302 到联邦地址`).toBe(FEDERATION_URL);
    }
  });

  test("当文件名单命中的包不 302：`node_modules/<pkg>/src/…` 交给 vite（不再为实现文件路径造伪出口）", async () => {
    const { base } = await bootDevServe(["@morlay/*"]);
    const reply = await request(
      base,
      "/_zephyr/@fs/tmp/x/node_modules/@morlay/zephyr-app/src/ui/index.ts",
    );
    expect(reply.status, "当文件的包交给 vite").toBe(200);
    expect(reply.body, "vite 收到的是 strip 之后的那份").toBe(
      "asset:/@fs/tmp/x/node_modules/@morlay/zephyr-app/src/ui/index.ts",
    );
    const other = await request(base, "/_zephyr/@fs/tmp/x/node_modules/demo/client.js");
    expect(other.status, "不在名单里的包仍 302").toBe(302);
  });

  test("末段带 `.` 的路径回 404（? 之后的串不参与判定）", async () => {
    const { base } = await bootDevServe();
    expect((await request(base, "/foo.json")).status, "/foo.json 不是页面").toBe(404);
    expect((await request(base, "/foo.json?x=1")).status, "query 不参与判定").toBe(404);
  });

  test("非 GET / HEAD 回 404（同一条地址 GET 回骨架）", async () => {
    const { base } = await bootDevServe();
    expect((await request(base, "/settings/models")).status, "GET 回骨架").toBe(200);
    expect((await request(base, "/settings/models", "POST")).status, "POST 回 404").toBe(404);
  });

  test("页面认证仍排在骨架之前：authorizeIndex 拒绝时不回骨架", async () => {
    const { serve, base } = await bootDevServe();
    serve.withAuthorize((_req, res) => {
      res.writeHead(401, { "content-type": "text/plain; charset=utf-8" });
      res.end("denied");
      return false;
    });

    const reply = await request(base, "/settings/models");
    expect(reply.status).toBe(401);
    expect(reply.body).toBe("denied");
  });
});
