// 用例支撑：一份「真起得来」的最小 dev 清单（web + dev 行），app 目录是一个静态夹具。
//
// 为什么用真 vite 起（而不是替身 `ViteHandoff`）：`startDev` 的判据是「首页 200、close 后端口释放」——
// 那两条只有在**真的**有 http 服务与 vite 时才成立；替身会让用例变成「测自己写的替身」。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import {
  bootstrapApplication,
  configure,
  Injectable,
  Logger,
  type App,
  without,
} from "@morlay/zephyr";
import { AppEnvBase, type AppEnvValues, WebStartup } from "@morlay/zephyr-app";
import {
  provideApiGateway,
  provideTypert,
  provideWeb,
  WebStartupDefault,
} from "@morlay/zephyr-app/testing";
import { devProviders } from "../../dev/provide.ts";
import { FederationDefault } from "../../federation/federation.service.ts";

/** 夹具应用目录（`src/client/index.html` + 它 `type="module"` 那个相对 src 指的入口 `app-boot.ts`）。 */
export const DEV_FIXTURE = new URL("../fixtures/dev-app/", import.meta.url).pathname;

/** 一次装配好、但还没起来的 dev 环境（树里已经带了全部部署事实，用例不用再给第二份）。 */
export interface DevFixture {
  readonly app: App;
  /** 装配根（`AppEnv.values.profileDir`：页面根由它的 `src/client` 派生）。 */
  readonly repoRoot: string;
  /** 这次装配里 `Logger` 收到的每一行（`dev` 会话报出来的事实，用例据它判）。 */
  readonly logs: readonly string[];
}

/**
 * 收集日志的 `Logger` 值行（装配面提供，不替任何内部协作者）：`format` 与参数按一行拼起来。
 */
@Injectable()
class RecordingLogger extends Logger {
  readonly lines: string[] = [];

  error(format: unknown, ...params: unknown[]): void {
    this.lines.push(`${String(format)} ${params.map(String).join(" ")}`);
  }

  warn(format: unknown, ...params: unknown[]): void {
    this.lines.push(`${String(format)} ${params.map(String).join(" ")}`);
  }

  info(format: unknown, ...params: unknown[]): void {
    this.lines.push(`${String(format)} ${params.map(String).join(" ")}`);
  }

  debug(format: unknown, ...params: unknown[]): void {
    this.lines.push(`${String(format)} ${params.map(String).join(" ")}`);
  }
}

/**
 * dev 行树的开关（`devProviders` 的入参与缺省值：非打包、HMR 全开）。
 *
 * 显式声明这一面而不是 `Omit<Parameters<…>[0], "packaged">`：后者在 `devProviders` 的入参是索引签名时
 * 会退化成 `{}`（空对象类型），夹具的默认值 `{}` 就说不清「省了哪些开关」。
 */
interface DevSwitches {
  /** 打包形态（`true` 时全部预编译，且页面模块按 production 出）。 */
  readonly packaged?: boolean;
  /** 两半 HMR 的开关。 */
  readonly hmr?: { readonly client?: boolean; readonly server?: boolean };
  /** 装配根（缺省仓库里的夹具应用）：换成另一份页面骨架就是另一棵树。 */
  readonly profileDir?: string;
  /**
   * 当文件名单（`Federation.dev.include`）：显式给一组不同的，覆盖 `devProviders()` 的缺省。
   *
   * 它进的是**树里的那一行配置**（`configure(FederationDefault, …)`），不是 `startDev` 的入参。
   */
  readonly devInclude?: readonly string[];
}
/**
 * 装配一棵 dev 行树：端口取 0（并行 spec 不抢端口），数据根在 tmpdir。
 * @param mode - `devProviders` 的开关（形态与两半 HMR；缺省非打包、HMR 全开）与装配根。
 * @returns 行树与装配根。
 */
export async function mountDev(mode: DevSwitches = {}): Promise<DevFixture> {
  const dataDir = await mkdtemp(join(tmpdir(), "zephyr-dev-start-"));
  // 紧跟着就登记清理：用例中途失败也不留（测试根目录在项目的 `.tmp/` 下）。
  onTestFinished(() => rm(dataDir, { recursive: true, force: true }));
  const repoRoot = mode.profileDir ?? DEV_FIXTURE;
  @Injectable()
  class Env extends AppEnvBase {
    readonly values: AppEnvValues = {
      profileDir: repoRoot,
      dataDir,
      defaultWorkingDirectory: repoRoot,
    };

    readonly cacheDir = join(dataDir, "cache");

    readonly profileManifest = join(repoRoot, "package.json");
  }
  const logger = new RecordingLogger();
  const devRows = devProviders({
    packaged: mode.packaged ?? false,
    ...(mode.hmr === undefined ? {} : { hmr: mode.hmr }),
  });
  const app = await bootstrapApplication({
    providers: [
      Env,
      { provide: Logger, useValue: logger },
      // 端口/地址写在值行里（不碰 `WebStartupDefault` 的缺省 3080：并行用例会互相抢；
      // 换成自定义实现同时验证「`WebStartup` 契约可替换」）。
      ...provideWeb(without(WebStartupDefault)),
      { provide: WebStartup, useValue: { values: { port: 0, host: "127.0.0.1" } } },
      // 宿主运行时：dev 行要 WebServer（端口）；wire 载体由上游 api-gateway 注册（要 webServer）。
      ...provideTypert(),
      ...provideApiGateway(),
      ...(mode.devInclude === undefined
        ? devRows
        : configure(FederationDefault, { dev: { include: mode.devInclude } }).apply(devRows)),
    ],
    timeoutMs: 60_000,
  });
  return { app, repoRoot, logs: logger.lines };
}
