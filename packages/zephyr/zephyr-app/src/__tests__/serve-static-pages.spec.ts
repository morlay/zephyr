/**
 * 生产态的页面兜底与例外前缀：例外前缀 → 资产 → 末段带 `.` 的 404 → 其余 GET / HEAD 回页面骨架 → 非 GET/HEAD 404。
 *
 * 真 HTTP 请求驱动：静态目录里只有 `index.html` 与一份联邦产物。
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootstrapApplication, Injectable, type App } from "@morlay/zephyr";
import { onTestFinished } from "vitest";
import { productionProviders } from "@morlay/zephyr-app";
import {
  describe,
  expect,
  test,
  WebServer,
  WebServerDefault,
  WebStartup,
} from "@morlay/zephyr-app/testing";

@Injectable()
class Startup0 extends WebStartup {
  readonly values = { host: "127.0.0.1", port: 0, trustedHosts: [] };
}

/** 静态目录里的 `index.html` 正文（断言页面骨架就用它）。 */
const INDEX_HTML = '<!doctype html><div id="root"></div>\n';

/** 一份「静态目录 + 生产态投递」的装配：`base` 是访问基址。 */
interface StaticWeb {
  readonly base: string;
}

/**
 * 起一份生产态静态投递的装配：临时静态目录里只有 `index.html` 与一份联邦产物。
 * @returns 访问基址（收尾由 `onTestFinished` 负责）。
 */
async function bootStatic(): Promise<StaticWeb> {
  const dir = await mkdtemp(join(tmpdir(), "zephyr-serve-static-pages-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "index.html"), INDEX_HTML, "utf8");
  await mkdir(join(dir, "demo@1.2.3"), { recursive: true });
  await writeFile(join(dir, "demo@1.2.3", "client.js"), "export const ok = 1;\n", "utf8");
  const app: App = await bootstrapApplication({
    providers: [Startup0, WebServerDefault, ...productionProviders({ clientModulesDir: dir })],
    timeoutMs: 10_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  const web = app.get(WebServer);
  return { base: `http://127.0.0.1:${String(web.port)}` };
}

/**
 * 请求一条路径。
 * @param base - 访问基址。
 * @param path - 请求路径。
 * @param method - 请求方法（缺省 GET）。
 * @returns 状态与正文。
 */
async function request(
  base: string,
  path: string,
  method = "GET",
): Promise<{ status: number; body: string }> {
  const response = await fetch(`${base}${path}`, { method });
  return { status: response.status, body: await response.text() };
}

describe("页面兜底与例外前缀（生产态静态投递）", { timeout: 20_000 }, () => {
  test("任意页面地址回 200 且正文是 index.html（含 / 与 /index.html）", async () => {
    const { base } = await bootStatic();
    for (const path of [
      "/",
      "/index.html",
      "/settings/models",
      "/conversations/abc",
      "/settings/models?tab=general",
    ]) {
      const reply = await request(base, path);
      expect(reply.status, `${path} 应回页面骨架`).toBe(200);
      expect(reply.body, `${path} 应回页面骨架`).toBe(INDEX_HTML);
    }
  });

  test("例外前缀不走页面兜底：/api、/_zephyr 404，/.well-known/ 204", async () => {
    const { base } = await bootStatic();
    expect((await request(base, "/api/x")).status, "/api/x 不是页面").toBe(404);
    expect((await request(base, "/_zephyr/nowhere")).status, "/_zephyr 不是页面").toBe(404);
    expect((await request(base, "/.well-known/x")).status, "空应答").toBe(204);
  });

  test("资产仍按 URL ↔ 文件投递：/_zephyr/@modules 前缀可用", async () => {
    const { base } = await bootStatic();
    const reply = await request(base, "/_zephyr/@modules/demo@1.2.3/client.js");
    expect(reply.status).toBe(200);
    expect(reply.body).toContain("export const ok = 1");
  });

  test("末段带 `.` 的路径回 404（? 之后的串不参与判定）", async () => {
    const { base } = await bootStatic();
    expect((await request(base, "/foo.json")).status, "/foo.json 不是页面").toBe(404);
    expect((await request(base, "/foo.json?x=1")).status, "query 不参与判定").toBe(404);
  });

  test("非 GET / HEAD 回 404（同一条地址 GET 回骨架）", async () => {
    const { base } = await bootStatic();
    expect((await request(base, "/settings/models")).status, "GET 回骨架").toBe(200);
    expect((await request(base, "/settings/models", "POST")).status, "POST 回 404").toBe(404);
  });
});
