// `cuaAccess` 组的**宿主面**：`CuaAccessEndpointRow` 继承 `endpoint/` 的契约类，把十四个 `cuaAccess/*` 方法
// 转发到上游 `CuaAccess` 契约。
//
// 判据三条：
// - **转发**：每个方法落到契约实例上，返回值原样透传（不包 `RemoteResult`）；
// - **不再是 404**：`cuaAccess/*` 在 `RemoteHandlers` 上有 handler（上游 `ui-cua` 的应用授权页读它）；
// - **没有承载者时不许静默**：本仓没装 `@deepseek-ai/dsh-cua`，`cuaAccess` 这个名字上没有人——那时第一次
//   调用必须抛一条点名「该由谁提供」的错误，而不是 `Cannot read properties of undefined`。
import { bootstrapApplication } from "@morlay/zephyr";
import {
  provideApiGateway,
  provideRemoteGroups,
  provideTypert,
  RemoteHandlers,
} from "@morlay/zephyr-app";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { CuaAccess } from "../contract/index.ts";
import { CuaAccessEndpointRow } from "../server/cua-access.endpoint.ts";

/** 上游 `CuaAccess` 的替身：每个方法记一次调用，回可辨认的值。 */
class CuaAccessStub {
  /** 收到的调用（方法名顺序）。 */
  readonly calls: string[] = [];

  /**
   * 各应用登记的图标。
   * @returns 应用 id → data URL。
   */
  async applicationIcons(): Promise<Record<string, string>> {
    this.calls.push("applicationIcons");
    return { a1: "data:image/png;base64,AA==" };
  }

  /**
   * 已登记的应用与授权状态。
   * @returns 应用级授权视图。
   */
  async applications(): Promise<{
    allowedApps: readonly unknown[];
    blockedApps: readonly unknown[];
    persistentAvailable: boolean;
  }> {
    this.calls.push("applications");
    return { allowedApps: [], blockedApps: [], persistentAvailable: true };
  }

  /** 打开「持久 PTC」（替身：只记调用）。 */
  async enablePersistentPtc(): Promise<void> {
    this.calls.push("enablePersistentPtc");
  }

  /**
   * 有没有哪一行负责显示窗口预览。
   * @returns 替身恒回 `true`（有）。
   */
  previewAvailable(): boolean {
    this.calls.push("previewAvailable");
    return true;
  }

  /**
   * 某个会话对某个应用有过判定时的图标。
   * @param sessionId - 会话 id。
   * @param id - 应用 id。
   * @returns 替身恒回 `null`（没有图标）。
   */
  async sessionAppIcon(sessionId: string, id: string): Promise<string | null> {
    this.calls.push(`sessionAppIcon:${sessionId}:${id}`);
    return null;
  }

  /**
   * 打开系统的授权设置页。
   * @param permission - 系统权限。
   * @param locale - UI 语种。
   */
  async openSettings(permission: string, locale: string): Promise<void> {
    this.calls.push(`openSettings:${permission}:${locale}`);
  }

  /**
   * 持久 PTC 的当前配置。
   * @returns 状态与可写性。
   */
  async ptcConfiguration(): Promise<{ persistent: boolean; writable: boolean }> {
    this.calls.push("ptcConfiguration");
    return { persistent: false, writable: true };
  }

  /**
   * 申请一个系统权限。
   * @param permission - 系统权限。
   * @param locale - UI 语种。
   * @returns 申请之后的权限状态。
   */
  async requestPermission(permission: string, locale: string): Promise<unknown> {
    this.calls.push(`requestPermission:${permission}:${locale}`);
    return {
      platform: "windows",
      sessionLocked: false,
      captureAvailable: true,
      elevated: false,
      helper: {},
    };
  }

  /**
   * 重试一个应用的授权。
   * @param id - 应用 id。
   */
  async retryApproval(id: string): Promise<void> {
    this.calls.push(`retryApproval:${id}`);
  }

  /**
   * 撤销一个应用的授权。
   * @param id - 应用 id。
   */
  async revoke(id: string): Promise<void> {
    this.calls.push(`revoke:${id}`);
  }

  /**
   * 拦截 / 放开系统输入。
   * @param blocked - 是否拦截。
   */
  async setSystemInputBlocked(blocked: boolean): Promise<void> {
    this.calls.push(`setSystemInputBlocked:${String(blocked)}`);
  }

  /**
   * 系统输入拦截的当前配置。
   * @returns 状态与可写性。
   */
  async systemInputConfiguration(): Promise<{ blocked: boolean | null; writable: boolean }> {
    this.calls.push("systemInputConfiguration");
    return { blocked: null, writable: false };
  }

  /**
   * 宿主系统层面的授权状态。
   * @returns 权限状态。
   */
  async systemStatus(): Promise<unknown> {
    this.calls.push("systemStatus");
    return {
      platform: "windows",
      sessionLocked: false,
      captureAvailable: true,
      elevated: false,
      helper: {},
    };
  }
}

/**
 * 起最小宿主装配：替身契约 + 宿主端点行 + 组装载入口（`RemoteHandlers` 从 `provideApiGateway()` 来）。
 * @param withCua - 交不交 `CuaAccess` 契约面；`false` 是「本仓没有承载者」的形态。
 * @returns 装配好的 app 面。
 */
async function boot(withCua = true): Promise<{
  handlers: RemoteHandlers;
  row: CuaAccessEndpointRow;
  stub: CuaAccessStub;
}> {
  const stub = new CuaAccessStub();
  const app = await bootstrapApplication({
    providers: [
      ...provideTypert(),
      ...provideApiGateway(),
      ...(withCua ? [{ provide: CuaAccess, useValue: stub }] : []),
      CuaAccessEndpointRow,
      ...provideRemoteGroups(),
    ],
    timeoutMs: 20_000,
  });
  onTestFinished(() => app.dispose().catch(() => {}));
  return { handlers: app.get(RemoteHandlers), row: app.get(CuaAccessEndpointRow), stub };
}

describe("cuaAccess 的宿主面", { timeout: 30_000 }, () => {
  // `revoke` / `retryApproval` 的实参是**品牌化**的应用 id（`CuaApplicationId`），进程内造不出来：那两个
  // 走 wire 那一条（wire 上是裸字符串，由网关送进契约）——见下一条用例。
  test("十个无品牌实参的方法都转发到上游 CuaAccess 契约，返回值与形参原样过去", async () => {
    const { row, stub } = await boot();
    expect(await row.applications()).toEqual({
      allowedApps: [],
      blockedApps: [],
      persistentAvailable: true,
    });
    expect(await row.applicationIcons()).toEqual({ a1: "data:image/png;base64,AA==" });
    expect(await row.ptcConfiguration()).toEqual({ persistent: false, writable: true });
    expect(await row.systemInputConfiguration()).toEqual({ blocked: null, writable: false });
    await row.enablePersistentPtc();
    await row.openSettings("accessibility", "zh-CN");
    await row.setSystemInputBlocked(true);
    await row.requestPermission("screenRecording", "en");
    await row.systemStatus();
    expect(await row.previewAvailable(), "布尔返回值原样透传").toBe(true);
    expect(stub.calls, "每一条都要真的落到契约上（形参也原样过去）").toEqual([
      "applications",
      "applicationIcons",
      "ptcConfiguration",
      "systemInputConfiguration",
      "enablePersistentPtc",
      "openSettings:accessibility:zh-CN",
      "setSystemInputBlocked:true",
      "requestPermission:screenRecording:en",
      "systemStatus",
      "previewAvailable",
    ]);
  });

  test("wire 上 `cuaAccess/*` 有 handler：不再是 404，且落到契约上", async () => {
    const { handlers, stub } = await boot();
    const applications = await handlers.invoke("cuaAccess/applications", {});
    expect(applications, `applications 的返回值：${JSON.stringify(applications)}`).toEqual({
      allowedApps: [],
      blockedApps: [],
      persistentAvailable: true,
    });
    await handlers.invoke("cuaAccess/setSystemInputBlocked", { blocked: false });
    // 品牌实参的两个方法只能从这里进：wire 上是裸字符串，网关按 descriptor 铸成 `CuaApplicationId`。
    await handlers.invoke("cuaAccess/revoke", { id: "a2" });
    await handlers.invoke("cuaAccess/retryApproval", { id: "a3" });
    // 品牌实参 + 会话 id 的那一条同理：`sessionId` 也要网关铸成 `SessionId`。
    expect(
      await handlers.invoke("cuaAccess/sessionAppIcon", { sessionId: "s1", id: "a4" }),
      "没有判定时是 null（不是 undefined）",
    ).toBe(null);
    expect(stub.calls, "wire 那几次也要真的落到契约上").toEqual([
      "applications",
      "setSystemInputBlocked:false",
      "revoke:a2",
      "retryApproval:a3",
      "sessionAppIcon:s1:a4",
    ]);
  });

  // 本仓没装 `@deepseek-ai/dsh-cua`：「没发布」这一档必须点名该由谁提供。
  test("上游 cuaAccess 没发布：第一次调用就抛，文案点名该由谁提供", async () => {
    const { row } = await boot(false);
    await expect(row.applications()).rejects.toThrow(/cuaAccess：上游 CuaAccess 服务没有发布/u);
    await expect(row.applications()).rejects.toThrow(/dsh-cua/u);
  });
});
