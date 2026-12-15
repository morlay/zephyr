// 测试用的**最小行**：UI 机制不认识 client 能力（`remote` / `configForms` 的真实现归 `@morlay/zephyr-app`），
// 这里给满足上游 `inject` 声明与 `mount` 依赖的最小替身——只在用例里用，不进任何生产出口。
import { DeveloperToolsPreference } from "@deepseek-ai/dsh-client-ui-settings/src/client/developer-tools.ts";
import type { DeveloperToolsSettings } from "@deepseek-ai/dsh-client-ui-settings/src/developer-tools-settings.ts";
import type {
  ConfigForm,
  ConfigFormSnapshot,
} from "@deepseek-ai/dsh-client-ui-settings/src/client/config-form-types.ts";
import type { SettingsDescribeFace } from "@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts";
import { Injectable } from "@morlay/zephyr";
import { ConfigFormsClient } from "@morlay/zephyr-ui/contract";

/**
 * `remote` 服务的最小占位：上游 `locale` / `theme` 的 `inject` 名单里点了它的名（真实装配由
 * `@morlay/zephyr-app` 的 `RemoteDefault` 行提供）。这两行不读它，只要它在 cordis store 里有名字。
 */
@Injectable({ name: "remote" })
export class RemoteStub {}

/**
 * `configForms` 的最小替身：`get()` 给一个恒空的不可写表单（主题 / 字典行在 apply 期各读一次）。
 */
@Injectable()
export class ConfigFormsStub extends ConfigFormsClient {
  readonly developerTools = new DeveloperToolsPreference({
    getSnapshot: (): ConfigFormSnapshot<DeveloperToolsSettings> => EMPTY_SNAPSHOT,
    subscribe: (): (() => void) => () => {},
    mutate: async (): Promise<boolean> => false,
    set: async (): Promise<boolean> => false,
    unset: async (): Promise<boolean> => false,
  });

  describe(): SettingsDescribeFace {
    throw new Error("ConfigFormsStub.describe()：测试替身没有 Host 文档可答");
  }

  whileServed(
    ..._args: Parameters<ConfigFormsClient["whileServed"]>
  ): ReturnType<ConfigFormsClient["whileServed"]> {
    throw new Error("ConfigFormsStub.whileServed()：测试替身没有 describe 镜像可观察");
  }

  get<T>(_entryId: string): ConfigForm<T> {
    return {
      getSnapshot: () => EMPTY_SNAPSHOT,
      subscribe: () => () => {},
      mutate: async () => false,
      set: async () => false,
      unset: async () => false,
    };
  }
}

/** 恒空的不可写快照（`status: unavailable`，无值）。 */
const EMPTY_SNAPSHOT: ConfigFormSnapshot<never> = Object.freeze({
  status: "unavailable",
  value: undefined,
  base: undefined,
  user: undefined,
  revision: undefined,
  writable: false,
});
