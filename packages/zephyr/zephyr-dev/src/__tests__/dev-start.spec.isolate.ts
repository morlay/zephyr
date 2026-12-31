// `startDev` 的会话面：**首页 200**、**close 后端口真的释放**（两条都是 CLI 唯一能看见的事实）。
//
// 为什么这组判据值得单独一条用例：dev 的收尾是「撤路由 → 停 vite → 释放端口」三步，任何一步漏了，
// 现象都是「Ctrl+C 之后第二次 `zephyr dev` 报端口被占」——那条错误离根因很远。
//
// **为什么是 `.isolate`**：它真起 vite dev 服务（真端口 + 真文件监听）。在默认池 `threads` 里跑，
// 全部用例通过后**进程仍会 SIGABRT**（真 vite 的原生绑定在 worker 线程退出时崩，单文件即可复现），
// 所以这个文件走 `.isolate` → `pool: forks`（独立子进程）。
//
// 这里**不替身 vite**：要判的正是「真起得来、真关得掉」，替身会让用例退化成测自己写的桩。
//
// **超时只用来防挂死，不是性能判据**，所以每条用例都用 {@link DEV_TIMEOUT}，不写更小的值：
// 全量跑（几百个文件并发）时同一个首请求在本机空跑是 34ms，满负载下实测被饿到 22s —— 卡在 20s
// 上限上会让这一条随机红，而红的原因与它要判的东西无关。
//
// 每条用例都登记 `onTestFinished` 兜底 close（`close()` 幂等）：断言失败或超时也要把 vite 的
// watcher 与端口拆掉。漏了这一步，泄漏的句柄让这个 forks 进程迟迟不退 —— 实测一次超时把整个文件
// 从 0.2s 拖到 50s，而这与「起得来 / 关得掉」的判断无关，只是噪音。
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { WebServer } from "@morlay/zephyr-app";
import { onTestFinished } from "vitest";
import { startDev, type DevSession } from "../dev/start.ts";
import { mountDev, type DevFixture } from "./support/dev-session.ts";

/** 每个用例的上限：只防挂死，不是性能判据（见文件头）。 */
const DEV_TIMEOUT = 60_000;

describe("startDev", () => {
  test("起来后首页 200，close() 之后端口释放（再连即失败）", { timeout: DEV_TIMEOUT }, async () => {
    const fixture = await mountDev();
    const session = await startDev({
      app: fixture.app,
      port: 0,
      host: "127.0.0.1",
    });
    // 兜底：超时 / 断言失败时也要拆（`close()` 幂等，下面的显式 close 不会重复拆）。
    onTestFinished(() => session.close());
    // 端口是**真的**那个：`port: 0` 时由系统分配，调用方只能从这里拿。
    expect(session.port).toBeGreaterThan(0);
    expect(session.url).toBe(`http://127.0.0.1:${String(session.port)}/`);

    const page = await fetch(session.url);
    expect(page.status).toBe(200);
    // 页面骨架来自夹具应用（`index.html`），入口 script 已被改写成绝对地址 `/_zephyr/@fs/<bootDir>/<entry>`。
    const html = await page.text();
    expect(html).toContain("<title>dev fixture</title>");
    expect(html).toContain("/_zephyr/@fs/");

    // close 之后端口释放：**同一个地址**再连必须失败（`fetch` 抛 ECONNREFUSED）。
    // 地址先存下来：`session` 之后会被清掉，用它的 `url` 就变成「fetch 一个空串」——那是另一种失败，
    // 判不出端口有没有释放。
    // 端口释放用**裸 TCP 连接**判，不用 `fetch`：undici 会复用第一次请求留下的 keep-alive 连接，
    // close 之后同一地址拿到的是 ECONNRESET（旧 socket 被服务端关掉）——它既不能证明「端口还听着」，
    // 也不能证明「端口放掉了」。新开 socket 拿到 `ECONNREFUSED` 才是「没人 listen」的直接证据。
    const port = session.port;
    expect(await probePort(port)).toBe("open");
    await session.close();
    expect(await probePort(port)).toBe("ECONNREFUSED");
  });

  test("close() 幂等：连调两次不抛", { timeout: DEV_TIMEOUT }, async () => {
    const fixture = await mountDev();
    const session = await startDev({ app: fixture.app });
    onTestFinished(() => session.close());
    await session.close();
    await expect(session.close()).resolves.toBeUndefined();
  });

  test(
    "客户端 HMR 关掉：页面不注入 /@vite/client（开着时才注入）",
    async () => {
      // 两半在同一夹具上对照：注入与否只能由「开关」解释，不能由夹具差异解释。
      const hmrOn = await mountDev();
      const onSession = await startOf(hmrOn);
      onTestFinished(() => onSession.close());
      const onHtml = await (await fetch(onSession.url)).text();
      await onSession.close();

      const hmrOff = await mountDev({ hmr: { client: false } });
      const session = await startOf(hmrOff);
      onTestFinished(() => session.close());
      const offHtml = await (await fetch(session.url)).text();

      expect(onHtml, "开着时页面带 HMR 客户端").toContain("/@vite/client");
      expect(offHtml, "关掉后页面不该再让浏览器去连 ws").not.toContain("/@vite/client");
      expect(offHtml, "页面仍由 vite 出（只是不再自己热更）").toContain("/@fs/");
    },
    DEV_TIMEOUT,
  );

  test(
    "只交已装配的树就能起会话：页面根与端口都来自树里的 AppEnv / WebServer",
    async () => {
      // 另一份页面骨架（不是仓库里的夹具）：调用方不给任何路径事实，页面只能来自树里的 `profileDir`。
      const root = await mkdtemp(join(tmpdir(), "zephyr-dev-root-"));
      onTestFinished(() => rm(root, { recursive: true, force: true }));
      await mkdir(join(root, "src", "client"), { recursive: true });
      await writeFile(join(root, "package.json"), '{"name":"other-root","type":"module"}', "utf8");
      await writeFile(
        join(root, "src", "client", "index.html"),
        '<!doctype html><html><head><title>other root</title></head><body><script type="module" src="./app-boot.ts"></script></body></html>',
        "utf8",
      );
      await writeFile(join(root, "src", "client", "app-boot.ts"), "export {};", "utf8");

      const fixture = await mountDev({ profileDir: root });
      const session = await startDev({ app: fixture.app });
      onTestFinished(() => session.close());

      const html = await (await fetch(session.url)).text();
      expect(html).toContain("<title>other root</title>");
      // 端口也是树里那份（`WebServer` 的实际监听值），不是调用方给的第二份。
      expect(session.port).toBe(fixture.app.get(WebServer).port);
    },
    DEV_TIMEOUT,
  );

  test(
    "当文件名单来自树里的 Federation 配置：点名的包当文件，未点名走联邦地址",
    async () => {
      // 同一份页面骨架（入口引一个裸说明符），只换树里的 `Federation.dev.include`——不是 `startDev` 的入参。
      const named = new URL("./fixtures/dev-app-named/", import.meta.url).pathname;

      // 名单不命中任何包：裸说明符交给联邦链（预编译地址）。
      const noneFixture = await mountDev({ profileDir: named, devInclude: ["probe-nothing/*"] });
      const noneSession = await startOf(noneFixture);
      onTestFinished(() => noneSession.close());
      const noneCode = await entryCodeOf(noneSession);
      expect(noneCode).toMatch(/\/_zephyr\/@modules\/@morlay\+zephyr-app@/u);
      // 会话报出来的当文件名单也是树里那一份（不是缺省常量）。
      expect(noneFixture.logs.join("\n")).toContain("probe-nothing/*");
      await noneSession.close();

      // 名单点名 `@morlay/zephyr-app`：同一个说明符走 vite 逐文件，不进联邦。
      const namedFixture = await mountDev({
        profileDir: named,
        devInclude: ["@morlay/zephyr-app"],
      });
      const namedSession = await startOf(namedFixture);
      onTestFinished(() => namedSession.close());
      const namedCode = await entryCodeOf(namedSession);
      expect(namedCode).not.toMatch(/\/@modules\//u);
      expect(namedCode).toContain("/packages/zephyr/zephyr-app/src/index.ts");
      expect(namedFixture.logs.join("\n")).toContain("@morlay/zephyr-app");
    },
    DEV_TIMEOUT,
  );

  test(
    "形态决定页面模块的 process.env.NODE_ENV：打包形态 production、dev 形态 development",
    async () => {
      // 两半在同一夹具上对照：替换值只能由「形态」解释，不能由夹具差异解释。
      const devFixture = await mountDev({ packaged: false });
      const devSession = await startOf(devFixture);
      onTestFinished(() => devSession.close());
      expect(await moduleEnvOf(devSession), "dev 形态保持 development").toBe("development");
      await devSession.close();

      const packagedFixture = await mountDev({ packaged: true });
      const packagedSession = await startOf(packagedFixture);
      onTestFinished(() => packagedSession.close());
      expect(await moduleEnvOf(packagedSession), "打包形态用 production").toBe("production");
    },
    DEV_TIMEOUT,
  );

  test(
    "形态决定页面模块的 JSX 运行时：production 走 jsx-runtime、development 走 jsxDEV",
    async () => {
      // 两半在同一份页面骨架（`dev-app-jsx` 的 `probe.tsx` 里有一个 JSX 元素）上对照：替换成哪个
      // 运行时只能由「形态」解释。
      // **为什么必须与形态一致**：预打包的 `react/jsx-dev-runtime.js` 是按 `process.env.NODE_ENV`
      // 选实现的——`nodeEnv=production` 时它选到 production 那份，`jsxDEV` 是 `undefined`；页面模块
      // 若仍写 `jsxDEV`，浏览器一句 `_jsxDEV is not a function`，整页白屏。
      const jsxFixture = new URL("./fixtures/dev-app-jsx/", import.meta.url).pathname;

      const devFixture = await mountDev({ profileDir: jsxFixture, packaged: false });
      const devSession = await startOf(devFixture);
      onTestFinished(() => devSession.close());
      const devCode = await jsxProbeCodeOf(devSession);
      expect(devCode, "dev 形态与 development 预打包配对").toContain("jsxDEV");
      await devSession.close();

      const packagedFixture = await mountDev({ profileDir: jsxFixture, packaged: true });
      const packagedSession = await startOf(packagedFixture);
      onTestFinished(() => packagedSession.close());
      const packagedCode = await jsxProbeCodeOf(packagedSession);
      expect(packagedCode, "production 形态不该再要 jsxDEV").not.toContain("jsxDEV");
      expect(packagedCode, "production 形态走 jsx-runtime（jsx / jsxs）").toContain("jsx-runtime");
    },
    DEV_TIMEOUT,
  );
});

/**
 * 用夹具起一个会话（部署事实全部来自树；命令行只给端口与地址）。
 * @param fixture - 装配好的 dev 环境。
 * @returns 会话。
 */
async function startOf(fixture: DevFixture): Promise<DevSession> {
  return await startDev({ app: fixture.app, port: 0, host: "127.0.0.1" });
}

/**
 * 取夹具里**带 JSX 那个模块**（`probe.tsx`）经 vite 转译后的代码：JSX 用的运行时看得到。
 * @param session - 会话。
 * @returns `probe.tsx` 的产物源码。
 */
async function jsxProbeCodeOf(session: DevSession): Promise<string> {
  const entry = await entryCodeOf(session);
  // 入口里对它的引用是相对路径改写后的 `/_zephyr/@fs/<…>/probe.tsx`：按文件名抓那一条。
  const src = /["']([^"']*probe\.tsx[^"']*)["']/u.exec(entry)?.[1];
  if (src === undefined)
    throw new Error(`入口模块里找不到 probe.tsx 的引用：${entry.slice(0, 400)}`);
  return await (await fetch(new URL(src, session.url))).text();
}

/**
 * 取页面入口模块里 `process.env.NODE_ENV` 被 vite 换成的值（经真 vite 转译）。
 * @param session - 会话。
 * @returns `development` 或 `production`。
 */
async function moduleEnvOf(session: DevSession): Promise<string> {
  const code = await entryCodeOf(session);
  const env = /nodeEnv\s*=\s*"([^"]+)"/u.exec(code)?.[1];
  if (env === undefined) throw new Error(`入口模块里找不到 nodeEnv：${code.slice(0, 400)}`);
  return env;
}

/**
 * 取页面入口模块经 vite 转译后的代码（裸说明符被改写成哪种地址都看得到）。
 * @param session - 会话。
 * @returns 入口模块源码。
 */
async function entryCodeOf(session: DevSession): Promise<string> {
  const html = await (await fetch(session.url)).text();
  // 页面里除了入口还有 vite 的 `/_zephyr/@vite/client`：按「指向 `/_zephyr/@fs/` 源文件」挑入口那一条。
  const src = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gu)]
    .map((match) => match[1])
    .find((value) => value?.includes("/@fs/") === true);
  if (src === undefined) throw new Error(`页面骨架里找不到入口 script：${html}`);
  return await (await fetch(new URL(src, session.url))).text();
}

/**
 * 探一个端口有没有人在 listen（新开一条 TCP 连接，不复用任何连接池）。
 * @param port - 端口。
 * @returns `open` 或错误码（`ECONNREFUSED` = 没人听）。
 */
async function probePort(port: number): Promise<string> {
  return await new Promise<string>((resolve) => {
    const socket = connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve("open");
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      socket.destroy();
      resolve(error.code ?? "error");
    });
  });
}
