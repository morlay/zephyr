// 判据：**应用侧的 client 清单一句话拼起来不撞名**（只算名字、不 boot，node 环境可跑）。
//
// `provide` 严格（同名再注册直接抛 `service "x" has been registered`）；链 + 座位 + 最小面的组合里
// 漏剔一个就抛。这条在**不 boot** 的前提下验。
import { tokenMetaOf, type ProviderEntry } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { galleryClientProviders } from "../client.provide.ts";

/**
 * 一条清单条目的实现类（取不到就是 `undefined`）。
 * @param entry - 清单条目。
 * @returns 实现类，或 `undefined`。
 */
function implOfEntry(entry: ProviderEntry): Function | undefined {
  const impl: unknown =
    typeof entry === "function" ? entry : "provide" in entry ? entry.provide : undefined;
  return typeof impl === "function" ? impl : undefined;
}

/**
 * 一条清单条目提供的服务名与实现类名（没有令牌元数据的条目跳过；多值令牌与纯令牌不算）。
 * @param entry - 清单条目。
 * @returns 服务名与实现类名，或 `undefined`。
 */
function registrationOfEntry(
  entry: ProviderEntry,
): { readonly name: string; readonly impl: string } | undefined {
  const impl = implOfEntry(entry);
  if (impl === undefined) return undefined;
  try {
    const meta = tokenMetaOf(impl);
    // 两种条目不参与「按名字注册」：多值令牌，与 `InjectionToken` 造的纯令牌（`value: true`）。
    // 后者是 `fromCordis(...)` 适配行——服务由上游插件按它自己的名字发布，装配器不 `provide`。
    return meta.multi || meta.value === true ? undefined : { name: meta.name, impl: impl.name };
  } catch {
    return undefined;
  }
}

describe("应用侧 client 清单", () => {
  test("整份清单里没有重复的服务名（`provide` 会在启动期抛）", () => {
    const seen = new Map<string, string[]>();
    for (const entry of galleryClientProviders()) {
      const registration = registrationOfEntry(entry);
      if (registration === undefined) continue;
      const { name, impl } = registration;
      seen.set(name, [...(seen.get(name) ?? []), impl]);
    }
    const duplicates = [...seen]
      .filter(([, impls]) => impls.length > 1)
      .map(([name, impls]) => `${name}（${impls.join(" + ")}）`);
    expect(duplicates, `重复注册：${duplicates.join(", ")}`).toEqual([]);
  });
});
