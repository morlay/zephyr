// 开发运行时的**启动面**：把「一棵已装配好的树」起成一个 dev 会话（CLI 只看会话，不看行树）。
//
// 为什么是 (b)「接收已装配的 App」而不是 (a)「内部自己 bootstrap 一棵只含 dev 行的树」：
//   - `zephyr dev` 只有**一棵**树——[开发构建与产物布局](../../../.agents/designs/20261113-开发构建与产物布局.md)的「行为与边界」写的就是
//     「清单 = `devProviders(mode)` + 应用 `server.ts` 的清单」。dev 行由应用清单给、域行也在同一棵树里；
//     这里再装一棵「只含 dev 行」的树，就是设计明确否掉的「CLI 树 + 应用树」两棵。
//   - 换树（`DevHmr` → dispose → 带 `?v=` 重新 import 清单）归 CLI：那是「先拆后起、卡住就退出」的流程事实，
//     不该搬进框架包；若这里自己装配，换树就要在 CLI 与库两处各写一遍。
//   - 部署事实只有一个来源（[目录契约](../../../zephyr-app/.agents/designs/20261114-目录契约.md)：行内只认 `AppEnv`）：树里已经有 `profileDir` / `dataDir` / 缓存根，
//     装配根、页面根、vite 缓存、数据根与当文件名单**都从树里读**——让调用方再交一份只会长出第二份，
//     然后就得写一段「核对两者一致」的代码来兜住自己。
//
// 于是本函数只做三件事：**报出地址与真实端口**（命令行给的期望值只用来提示顺延）、**起会话**、
// **收尾（幂等）**。
import { Logger, type App } from "@morlay/zephyr";
import { AppEnv, WebServer } from "@morlay/zephyr-app";
import { Federation } from "../federation/federation.contract.ts";
import { appBootDirOf } from "../internal/package-root.ts";

/**
 * 起一次 dev 会话要的输入：**已装配的树**与命令行那两格。
 *
 * 部署事实（装配根、页面根、vite 缓存、数据根、当文件名单）不在入参里——它们只从树里的
 * `AppEnv` / `Federation` 读，调用方不需要（也不该）再算一份。
 */
export interface DevOptions {
  /** 已装配的行树（含 dev 行：`devProviders()` 在应用清单里）。 */
  readonly app: App;
  /**
   * 期望的监听端口（`--port`，与 `WebStartup.values.port` 同一份）。
   *
   * 这里**只用来提示顺延**：值已经由启动器 `configureWebStartup({ port })` 下发给树里的 `WebStartup`，
   * 本函数不改任何监听值。缺省或 `0` 时以系统分配到的为准。
   */
  readonly port?: number;
  /** 期望的监听地址（`--host`，同上：只提示顺延，不下发）。 */
  readonly host?: string;
}

/** 树里的部署事实（装配根 / 页面根 / vite 缓存 / 数据根 / 当文件名单）：全部从已装配的树读。 */
interface DevFacts {
  readonly repoRoot: string;
  readonly dataDir: string;
  readonly appRoot: string;
  readonly cacheDir: string;
  readonly devFiles: readonly string[];
}

/** 一次 dev 会话：**只够 CLI 用**（端口、地址、收尾），行树不外露。 */
export interface DevSession {
  /** 实际监听的端口（`0` 时由系统分配，调用方要拿到真的那个）。 */
  readonly port: number;
  /** 宿主 http 地址（`http://127.0.0.1:<port>/`）。 */
  readonly url: string;
  /** 关掉：撤路由、停 vite、释放端口。幂等。 */
  close(): Promise<void>;
}

/**
 * 树里的部署事实：路径一律从 `AppEnv` 派生（它是路径的唯一来源），当文件名单从 `Federation` 那一行读。
 * @param app - 已装配的行树。
 * @param appEnv - 树里的环境。
 * @returns 五个事实。
 */
function factsOf(app: App, appEnv: AppEnv): DevFacts {
  return {
    repoRoot: appEnv.values.profileDir,
    dataDir: appEnv.values.dataDir,
    appRoot: appBootDirOf(appEnv.values.profileDir),
    cacheDir: appEnv.cacheDirOf("vite"),
    devFiles: app.get(Federation).config.dev.include,
  };
}

/**
 * 起一个 dev 会话。
 * @param options - 已装配的行树与命令行期望的监听端口 / 地址。
 * @returns 端口、地址与幂等的收尾。
 */
export async function startDev(options: DevOptions): Promise<DevSession> {
  const { app } = options;
  const appEnv = app.get(AppEnv);
  const webServer = app.get(WebServer);
  const facts = factsOf(app, appEnv);
  const port = webServer.port;
  const host = webServer.host;
  const url = `http://${host}:${String(port)}/`;
  report(app, options, facts, url);
  let closed: Promise<void> | undefined;
  return {
    port,
    url,
    // 幂等：重复 `close()` 只拆一次（`app.dispose()` 自己也保证逆序只跑一遍）。
    close: () => (closed ??= app.dispose()),
  };
}

/**
 * 启动记录：先说**访问地址**（info 级，用户要的第一句话），细节放 debug。
 *
 * 地址只能在这里报：dev 的装配里没有 `provideWeb()`（那是 preview / 打包形态的行），
 * 所以 `WebRuntimeService` 那句 origin 在 dev 链上不成立——起会话的这一处才是「谁在哪个地址上」的 home。
 *
 * 期望值与实际值不一致时给一条 warn：`--port` / `--host` 是命令行的值，而实际监听值可能被顺延
 * （端口被占）。两者不一致时页面在**另一个**端口上，这条是唯一能立刻定位的线索。
 * @param app - 行树（取 logger）。
 * @param options - 命令行给的两格（期望端口 / 地址）。
 * @param facts - 树里的部署事实。
 * @param url - 真实地址。
 */
function report(app: App, options: DevOptions, facts: DevFacts, url: string): void {
  const logger = app.get(Logger);
  logger.info("[dev] 访问地址 %s", url);
  logger.debug(
    "[dev] 会话就绪 %s（工作区=%s 页面=%s 数据根=%s 缓存=%s 当文件名单=%s）",
    url,
    facts.repoRoot,
    facts.appRoot,
    facts.dataDir,
    facts.cacheDir,
    facts.devFiles.length === 0 ? "(空 = 全部预编译)" : facts.devFiles.join(", "),
  );
  const actual = new URL(url);
  // 期望值来自命令行（`--port` / `--host`），**已经**经配置面交给 `WebStartup`（启动器负责折叠与下发）；
  // 因此两者不一致只剩一种解释：期望端口被占用，宿主顺延到了相邻端口（`WebServer` 上面已报过那一条）。
  const expected = [
    options.port === undefined || options.port === 0 || options.port === Number(actual.port)
      ? undefined
      : `port=${String(options.port)}`,
    options.host === undefined || options.host === actual.hostname
      ? undefined
      : `host=${options.host}`,
  ].filter((item): item is string => item !== undefined);
  if (expected.length === 0) return;
  logger.warn(
    "[dev] 命令行给的是 %s，实际监听 %s：期望端口被占用时宿主会顺延（见上面的端口告警），以实际地址为准。",
    expected.join(", "),
    url,
  );
}
