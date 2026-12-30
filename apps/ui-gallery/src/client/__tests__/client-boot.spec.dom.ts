// 判据：**真机浏览器半清单装得起来**（`galleryClientProviders()` 被 boot 过）。
//
// 判什么 / 不判什么：
// - **判**：清单能装配、每一行的 `onInit` 都跑完（`rows` 全 `started`）、主题行真的被激活
//   （`ThemeClient` 可读、8 张表随 `ui-theme/client` 求值、`setTheme` 经布局行的 `ThemePresenter`
//   投影到 `body[data-ds-dark-theme]`）、路由行建起地址表并落到首页（`/` 停在 `/`、`main` 无全局面板、
//   三页座位都在 `main` 里）、能干净卸载；
// - **不判**：渲染出什么（归 `packages/zephyr/zephyr-ui/src/gallery/__tests__/gallery-page.spec.dom.tsx`
//   与 `client-render` / `gallery-routes`）。
//
// **boot 两次**是「干净卸载」的判据形态：第一次没撤销干净，第二次装配就会撞名。
import { describe, expect, test } from "@morlay/zephyr/testing";
import { bootstrapApplication, Debugger as DebuggerToken, type App } from "@morlay/zephyr";
import {
  ConfigForms,
  LayoutClient,
  Router,
  SidebarRightTabs,
  SlotsClient as Slots,
  ThemeClient,
} from "@morlay/zephyr-ui/contract";
import { galleryClientProviders } from "../client.provide.ts";

/**
 * 装一次真机清单，跑完所有 `onInit`，验主题投影，然后卸载。
 * @param label - 第几次（诊断用）。
 * @returns 装配后的行数、失败行、主题目录大小、configForms 实现类名与 `setTheme` 后的 DOM 投影。
 */
async function bootOnce(label: string): Promise<{
  readonly rows: number;
  readonly failed: string[];
  readonly tokenCount: number;
  readonly formsClass: string;
  readonly darkAfterSet: boolean;
  readonly colorSchemeAfterSet: string;
  readonly darkAfterDispose: boolean;
}> {
  const base = galleryClientProviders();
  let app: App | undefined;
  try {
    app = await bootstrapApplication({ providers: base, timeoutMs: 60_000 });
  } catch (error) {
    throw new Error(
      `${label} 次装配失败：${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  const snapshot = app.get(DebuggerToken).diagnostics();
  const failed = snapshot.rows
    .filter((row) => row.state === "failed")
    .map((row) => `${row.name}：${row.reason ?? "(无原因)"}`);
  // 关键面：`provideUi()` 的行 onInit 没跑时这里会抛。
  expect(
    () => app.get(SidebarRightTabs).entries(),
    "sidebarRightTabs 面在装配后必须可用",
  ).not.toThrow();
  // 路由行建起了地址表：首页是 root（`path: ""`）、`main` 无全局面板（`selectPanel(null)`）。
  const router = app.get(Router);
  expect(router.match()?.route.path, "首页命中 root").toBe("");
  expect(app.get(LayoutClient).panelInfo.getSnapshot().activePanelId).toBeNull();
  // 三页座位都在 `main` 位置：首页 / 组件目录 / 组件详情各占一个键。
  const mainKeys = app
    .get(Slots)
    .entries("main")
    .map((entry) => entry.options.key);
  expect(mainKeys).toEqual(
    expect.arrayContaining(["conversation", "gallery-components", "gallery-component"]),
  );
  const forms = app.get(ConfigForms);
  const formsClass = Object.getPrototypeOf(forms).constructor.name;
  // 主题行被激活：目录与快照可读，`setTheme` 经布局行的 ThemePresenter 投影到 DOM。
  const theme = app.get(ThemeClient);
  const tokenCount = theme.exportInspectTokens().length;
  theme.setTheme("dark");
  const darkAfterSet = document.body.hasAttribute("data-ds-dark-theme");
  const colorSchemeAfterSet = document.documentElement.style.colorScheme;
  await app.dispose();
  return {
    rows: snapshot.rows.length,
    failed,
    tokenCount,
    formsClass,
    darkAfterSet,
    colorSchemeAfterSet,
    darkAfterDispose: document.body.hasAttribute("data-ds-dark-theme"),
  };
}

describe("真机浏览器半清单（galleryClientProviders）", () => {
  test("装得起来：所有行 onInit 跑完、主题行激活、主题能投影到 DOM、能干净卸载", async () => {
    const first = await bootOnce("第 1");
    expect(first.failed, `装配失败的行：\n${first.failed.join("\n")}`).toEqual([]);
    // 清单是「框架链 + 最小面 + 座位」：远小于 10 说明中间有行被跳过，那不是「装全了」。
    expect(first.rows).toBeGreaterThan(10);
    // `configForms` 是本 app 显式装的最小替身（真实现归业务包，本 app 不引业务包）。
    expect(first.formsClass).toBe("ConfigFormsInMemory");
    // 主题目录来自上游 `exportInspectTokens()`（内建 14 条起）。
    expect(first.tokenCount).toBeGreaterThanOrEqual(14);
    expect(
      first.darkAfterSet,
      "setTheme('dark') 后 ThemePresenter 应写 body[data-ds-dark-theme]",
    ).toBe(true);
    expect(first.colorSchemeAfterSet).toBe("dark");
    // 卸载时 ThemePresenter 收回它写过的东西。
    expect(first.darkAfterDispose).toBe(false);
  }, 120_000);

  test("装第二次也成功：第一次 dispose 真的撤销了它注册的一切", async () => {
    const second = await bootOnce("第 2");
    expect(second.failed, `装配失败的行：\n${second.failed.join("\n")}`).toEqual([]);
  }, 120_000);
});
