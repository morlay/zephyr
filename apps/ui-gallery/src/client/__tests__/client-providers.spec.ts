// 判据：应用侧 client 清单的**段与顺序**（5 段：两条最小行 + 框架链 + 四页页面座位 + 路由行）。
//
// 为什么要有这条：`provideRouter()` 必须写在页面座位之后（它从 `@PageRoute` 的登记表建地址表），
// 而四个页面座位又都得在清单里——顺序错了深链会被半张表判成未匹配（见前端路由机制设计的「入口」）。
// 只算清单、不 boot（node 环境可跑）；装得起来与真渲染归 `client-boot` / `client-render` / `gallery-routes`。
import type { ProviderEntry } from "@morlay/zephyr";
import { ConfigFormsInMemory, provideClientChain } from "@morlay/zephyr-app/ui";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { RouterDefault, provideRouter } from "@morlay/zephyr-ui/ui";
import { galleryPageSeats } from "../gallery/GallerySeat.tsx";
import { galleryClientProviders } from "../client.provide.ts";

/**
 * 一条清单条目提供的实现（类条目就是它自己，对象条目取 `provide`）。
 * @param entry - 清单条目。
 * @returns 实现，认不出时是 `undefined`。
 */
function implOf(entry: ProviderEntry): unknown {
  if (typeof entry === "function") return entry;
  if (typeof entry === "object" && entry !== null) return Reflect.get(entry, "provide");
  return undefined;
}

/**
 * 一条清单条目的可读名字（诊断信息里点名用）。
 * @param entry - 清单条目。
 * @returns 实现类名，认不出时是 `"?"`。
 */
function labelOf(entry: ProviderEntry): string {
  const impl = implOf(entry);
  return typeof impl === "function" && impl.name !== "" ? impl.name : "?";
}

describe("应用侧 client 清单（5 段）", () => {
  test("段与顺序：ConfigFormsInMemory → provideClientChain() → RootStandardFallback → 四页座位 → 路由行", () => {
    const entries = galleryClientProviders();
    const seats = galleryPageSeats();
    expect(seats.length, "四页各一个座位（概览 / 组件目录 / 组件详情 / 主题）").toBe(4);
    expect(entries.length, "清单就是这 5 段的拼接").toBe(
      1 + provideClientChain().length + 1 + seats.length + provideRouter().length,
    );
    expect(entries[0], "第一条是它要的最小面").toBe(ConfigFormsInMemory);
    for (const seat of seats) {
      expect(
        entries.some((entry) => implOf(entry) === seat),
        `座位 ${labelOf(seat)} 不在清单里`,
      ).toBe(true);
    }
    // 路由行在页面座位之后：`provideRouter()` 写在清单末尾那一段。
    const routerAt = entries.findIndex((entry) => implOf(entry) === RouterDefault);
    expect(routerAt, "路由行在清单里").toBeGreaterThan(-1);
    for (const seat of seats) {
      const at = entries.findIndex((entry) => implOf(entry) === seat);
      expect(at, `座位 ${labelOf(seat)} 排在路由行之前`).toBeLessThan(routerAt);
    }
    // 收尾行在清单最末（页面座位登记完之后按完整的表再驱动一次）。
    const last = entries.at(-1);
    const routerLast = provideRouter().at(-1);
    expect(last === undefined ? undefined : implOf(last)).toBe(
      routerLast === undefined ? undefined : implOf(routerLast),
    );
  });
});
