// 装配面：**只认 provider 清单**。
//
// 这里只有三样东西：
//   1. **部署值**：`AppEnv`（数据根 / 起始目录 / 装配根）——由启动器给，行自己 inject 它取值；
//   2. **清单本身**：最小宿主清单（部署参数 + 框架链）；
//   3. **不装业务行**：陈列页要的主题 8 张表由浏览器半的 `provideUi()`（`ThemeDefault` 行）带来，
//      宿主不需要设置 / 会话 / agent 域的任何行（`provideSetting()` 与主题设置 schema 只有设置页要用，
//      陈列页没有设置页，所以不装）。
import { configure, type ProviderEntry } from "@morlay/zephyr";
import { AppEnvDefault, provideAppEnv, provideFrameworkHost } from "@morlay/zephyr-app";

/** 部署参数：三项路径全由启动器给（不读 `process.cwd()`、不向上找目录）。 */
export interface GalleryProvidersOptions {
  /** 装配根（`AppEnv.profileDir`）：dev 是工作区。 */
  readonly profileDir: string;
  /** 数据根（`AppEnv.dataDir`，绝对路径）。 */
  readonly dataDir: string;
  /** 新会话 / agent 的起始目录（`AppEnv.defaultWorkingDirectory`）。 */
  readonly defaultWorkingDirectory: string;
}

/**
 * 最小宿主清单：部署参数（`AppEnv`）排第一条，接着一条 `provideFrameworkHost()`（web / connection /
 * api-groups / typert / remote-access / api-gateway / mux / logger）。
 *
 * 不装业务域（没有 agent / 会话 / 设置 / 沙箱 / 终端）——陈列页只吃静态前端与主题 token，
 * 宿主只需把页面与前端资产发出去。
 * @param options - 启动器给的三项路径。
 * @returns provider 清单。
 */
export function galleryProvidersOf(options: GalleryProvidersOptions): ProviderEntry[] {
  return [
    ...provideAppEnv(
      configure(AppEnvDefault, {
        profileDir: options.profileDir,
        dataDir: options.dataDir,
        defaultWorkingDirectory: options.defaultWorkingDirectory,
      }),
    ),
    ...provideFrameworkHost(),
  ];
}
