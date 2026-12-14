/**
 * `SettingsEndpoint` 的方法名与**上游 descriptor** 的一致性（防复发）。
 *
 * 这条判据曾经守的是一份手抄的方法名常量，而它抄错过：写成了 `describe / set / unset`——那三个里
 * `set` / `unset` 属于 **`credentials` 组**（同一个生成文件里两组都带 `describe`，读错 namespace 就会串）。
 * 现在方法名的 home 只有契约类上的 `@RemoteMethod()` 实参，判据因此是「契约类派生出的方法集 ==
 * 上游 `namespace === "settings"` 的 descriptor 方法集」，两头都不写死字符串。
 *
 * 上游那一头走**契约上的 `loadTypertRemote`**（装载行挂载用的同一条通道）：它才是这一组真正的
 * 远端身份，不必再有 `_internal/remote-descriptors.ts` 那样一份具名转出。
 */
import { isRecord, remoteDescriptorsOf, remoteGroupBindingOf } from "@morlay/zephyr-app/contract";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { SettingsEndpoint } from "../endpoint/settings.endpoint.ts";

/**
 * 契约上 `loadTypertRemote` 的产物里那一串 descriptor（模块互操作时剥 `default` 那一层）。
 * @returns 上游贡献的 descriptors。
 * @throws 契约上没有 `loadTypertRemote`，或产物不是 `{ descriptors: [...] }`。
 */
async function upstreamDescriptors(): Promise<readonly Record<string, unknown>[]> {
  const loaded: unknown = await remoteGroupBindingOf(SettingsEndpoint)?.loadTypertRemote?.();
  const contribution = isRecord(loaded) && loaded["default"] !== undefined ? loaded["default"] : loaded;
  const descriptors = isRecord(contribution) ? contribution["descriptors"] : undefined;
  if (!Array.isArray(descriptors)) {
    throw new Error("SettingsEndpoint.loadTypertRemote 的产物不是 { descriptors: [...] }");
  }
  return descriptors.filter((entry): entry is Record<string, unknown> => isRecord(entry));
}

/** 从 descriptor 表里取某个 namespace 的方法名（排序后便于比较）。 */
function methodsOfNamespace(
  descriptors: readonly Record<string, unknown>[],
  namespace: string,
): string[] {
  return descriptors
    .filter((descriptor) => descriptor["namespace"] === namespace)
    .map((descriptor) => descriptor["method"])
    .filter((method): method is string => typeof method === "string")
    .sort();
}

/** 契约类派生出的方法名（`@RemoteMethod()` 的实参即 wire 名）。 */
function settingsEndpointMethods(): string[] {
  return remoteDescriptorsOf(SettingsEndpoint)
    .descriptors.map((descriptor) => descriptor.method)
    .filter((method): method is string => typeof method === "string")
    .sort();
}

describe("settings 组的方法名", () => {
  test("契约类的方法集等于上游 descriptor 的 `settings` 方法集", async () => {
    const descriptors = await upstreamDescriptors();
    const upstream = methodsOfNamespace(descriptors, "settings");
    // 先钉住「解析确实拿到了这 5 个」（解析失手会得到空数组，那样下面的对齐会假绿）。
    expect(upstream).toEqual(["describe", "mutate", "openSettingsDocument", "replace", "update"]);
    expect(settingsEndpointMethods()).toEqual(upstream);
  });

  test("不含 `set` / `unset`：它们是 `credentials` 组的方法", async () => {
    const methods = settingsEndpointMethods();
    expect(methods).not.toContain("set");
    expect(methods).not.toContain("unset");
    // 反向核对：这两个名字确实在 descriptor 的**别的** namespace 里。
    const others = (
      await upstreamDescriptors()
    )
      .filter((descriptor) => descriptor["namespace"] !== "settings")
      .map((descriptor) => descriptor["method"]);
    expect(others).toContain("set");
    expect(others).toContain("unset");
  });
});
