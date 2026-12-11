// `AppEnv` 的共用默认实现（宿主侧）：契约面只有声明，路径规则住这里。
//
// 为什么单独一层而不是写在契约里：契约面（`@morlay/zephyr-app/contract`）会进浏览器图，
// 而这里的 `join` 来自 `node:path`——写进契约等于把 node 内置带到前端。
// 为什么不让每个替身各写一遍：`defaultWorkingDirectory` 与 `cacheDirOf` 是**同一条路径规则**，
// 抄二十几份就是二十几个漂移点；各包只覆盖 `values` / `cacheDir` / `profileManifest` 这些字段。
import { join } from "node:path";
import { AppEnv, type AppEnvValues } from "@morlay/zephyr-app/contract";

/** 需要「默认读口 + 缓存路径规则」的实现都继承它。 */
export abstract class AppEnvBase extends AppEnv {
  abstract readonly values: AppEnvValues;

  /**
   * 起始目录：与 {@link AppEnvValues.defaultWorkingDirectory} 是同一个部署值，不是派生计算。
   *
   * 落在基类上，「旧替身没给新字段」才不会变成编译错误（回落到 `profileDir`）。
   */
  get defaultWorkingDirectory(): string {
    return this.values.defaultWorkingDirectory ?? this.values.profileDir;
  }

  /**
   * 某个用途的缓存目录。
   * @param namespace - 用途（调用方自己定义）。
   * @returns `<cacheDir>/<namespace>`。
   */
  cacheDirOf(namespace: string): string {
    return join(this.cacheDir, namespace);
  }
}
