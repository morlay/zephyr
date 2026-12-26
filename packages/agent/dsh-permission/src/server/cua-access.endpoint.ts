// `cuaAccess` 组的**宿主行**：继承 `endpoint/` 的契约类，转发到上游 `CuaAccess` 契约。
//
// 为什么需要这一行：`RemoteGroupsHost` 只认我们自己标了 `@RemoteGroup()` 的宿主实例，而上游 `@deepseek-ai/dsh-cua`
// 的控制器在本仓**一行都没有装**（它的应用级授权面只在装了 CUA 那套 bundle 的部署里存在）。
// 少了这一行，`remote.cuaAccess` 挂得出来、`cuaAccess/*` 一个 handler 都没有：浏览器一调就是 404，
// 装配期完全看不出来。
//
// **这一组在本仓没有承载者**（`cuaAccess` 没人发布），所以 shape 是「有行 + 显式报错」：注入用
// `inject.optional`，取面在第一次调用时做，缺失就抛一条指名道姓的错误（见 `face()`）。
// 不在 `onInit` 里抛：这一行装在真机装配里，而这一组的上游服务在本部署永远没人发布——装配期抛会让
// 整个应用起不来（一个组的 404 不值得白屏），第一次请求时抛才是「替换掉那个 404」的位置。
import type {
  CuaApplicationId,
  CuaApplicationState,
  CuaSessionApp,
  CuaSystemPermission,
  CuaSystemPermissionState,
} from "@deepseek-ai/dsh-cua/types";
import { SessionId } from "@morlay/dsh-session/contract";
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { CuaAccess } from "@morlay/dsh-permission/contract";
import { CuaAccessEndpoint } from "@morlay/dsh-permission/endpoint";

/** `cuaAccess` 组的宿主实现（十四个方法都在契约上，实现只是转发）。 */
@RemoteGroup()
@Injectable()
export class CuaAccessEndpointRow extends CuaAccessEndpoint implements OnInit {
  /**
   * 上游 `CuaAccess`（`@Injectable({ name: "cuaAccess" })` 的投影契约）。
   *
   * **optional 是它的真实形态**：本仓没有装 `@deepseek-ai/dsh-cua`，这个名字上没有人；必需注入会在
   * 装配预检里让整机起不来，而缺的只是「应用级授权」这一组。
   */
  private readonly cua = inject.optional(CuaAccess);

  /** 行 ctx：调用时按上游名补一次（承载体将来由别的行按名字发布时，这里不用改）。 */
  private ctx: Context | undefined;

  /**
   * 记下本行的 ctx。
   * @param ctx - 行 ctx。
   */
  onInit(ctx: Context): void {
    this.ctx = ctx;
  }

  // 回**裸值**：`RemoteResult` 由桥与客户端面各包一层，宿主再包就是双包。失败是抛异常。

  /**
   * 各应用登记的图标（data URL）。
   * @returns 应用 id → 图标。
   */
  override async applicationIcons(): Promise<Record<string, string>> {
    return await this.face().applicationIcons();
  }

  /**
   * 已登记的应用与它们当前的授权状态。
   * @returns 应用级授权视图。
   */
  override async applications(): Promise<CuaApplicationState> {
    return await this.face().applications();
  }

  /** 把「持久 PTC」打开（上游自己校验可写性）。 */
  override async enablePersistentPtc(): Promise<void> {
    await this.face().enablePersistentPtc();
  }

  /**
   * 打开系统的授权设置页并定位到某个权限。
   * @param permission - 系统权限。
   * @param locale - UI 语种（上游用它挑设置页的文案）。
   */
  override async openSettings(permission: CuaSystemPermission, locale: string): Promise<void> {
    await this.face().openSettings(permission, locale);
  }

  /**
   * 有没有哪一行负责显示窗口预览（没有就藏掉那份偏好）。
   * @returns 能显示预览时为 `true`。
   */
  override async previewAvailable(): Promise<boolean> {
    return this.face().previewAvailable();
  }

  /**
   * 有没有哪一行负责显示操作动画（没有就藏掉那份偏好）。
   * @returns 能显示动画时为 `true`。
   */
  override async animationsAvailable(): Promise<boolean> {
    return this.face().animationsAvailable();
  }

  /**
   * 持久 PTC 的当前配置。
   *
   * 上游 0.4.0-rc.1 把 `writable` 拿掉了（动态开关不受支持，`enablePersistentPtc` 只认已持久化好的运行时），
   * 所以这一面与上游同形只剩 `persistent`。
   * @returns 开着没有。
   */
  override async ptcConfiguration(): Promise<{ persistent: boolean }> {
    return this.face().ptcConfiguration();
  }

  /**
   * 申请一个系统权限（会弹系统对话框）。
   * @param permission - 系统权限。
   * @param locale - UI 语种。
   * @returns 申请之后的权限状态。
   */
  override async requestPermission(
    permission: CuaSystemPermission,
    locale: string,
  ): Promise<CuaSystemPermissionState> {
    return await this.face().requestPermission(permission, locale);
  }

  /**
   * 重试一个应用的授权。
   * @param id - 应用 id。
   */
  override async retryApproval(id: CuaApplicationId): Promise<void> {
    await this.face().retryApproval(id);
  }

  /**
   * 撤销一个应用的授权。
   * @param id - 应用 id。
   */
  override async revoke(id: CuaApplicationId): Promise<void> {
    await this.face().revoke(id);
  }

  /**
   * 一个会话（含归并上来的子 agent）对某个应用有过判定时，读那个应用的图标。
   * @param sessionId - 会话 id（wire 上是裸字符串，这里铸成品牌身份）。
   * @param id - 应用 id。
   * @returns 原生 PNG 的 data URL；没有判定、判定里没记目标、或目标已不存在时是 `null`。
   */
  override async sessionAppIcon(
    sessionId: SessionId,
    id: CuaApplicationId,
  ): Promise<string | null> {
    return await this.face().sessionAppIcon(SessionId(sessionId), id);
  }

  /**
   * 一个活着的会话操作过的应用清单（每变一次推一份完整清单）。
   * @param sessionId - 会话 id（wire 上是裸字符串，这里铸成品牌身份）。
   * @param signal - 流生命周期。`cancellation.parameter` 让载具带上它；取不到时给一个不会 abort 的，
   *   与 `WorkspaceEndpoint.follow` 同一处置——上游那个形参是必需的，而本仓的契约让它可选。
   * @returns 每次变化时的完整清单。
   */
  override sessionApps(
    sessionId: SessionId,
    signal?: AbortSignal,
  ): AsyncIterable<readonly CuaSessionApp[]> {
    return this.face().sessionApps(SessionId(sessionId), signal ?? new AbortController().signal);
  }

  /**
   * 拦截 / 放开系统输入。
   * @param blocked - 是否拦截。
   */
  override async setSystemInputBlocked(blocked: boolean): Promise<void> {
    await this.face().setSystemInputBlocked(blocked);
  }

  /**
   * 系统输入拦截的当前配置。
   * @returns 拦截状态与能不能改。
   */
  override async systemInputConfiguration(): Promise<{
    blocked: boolean | null;
    writable: boolean;
  }> {
    return this.face().systemInputConfiguration();
  }

  /**
   * 宿主系统层面的授权状态。
   * @returns 权限状态。
   */
  override async systemStatus(): Promise<CuaSystemPermissionState> {
    return await this.face().systemStatus();
  }

  /**
   * 取上游契约面：先按令牌，再按上游名（`ctx.get` 是本仓 `Context` 上的公开成员）。
   * @returns 上游 `CuaAccess`。
   * @throws Error 两种取法都没拿到时抛，文案点名该由谁提供。
   */
  private face(): CuaAccess {
    const instance: unknown = this.cua ?? this.ctx?.get("cuaAccess", false);
    if (!isCuaAccess(instance)) {
      throw new Error(
        "cuaAccess：上游 CuaAccess 服务没有发布——本仓没有装 `@deepseek-ai/dsh-cua` 的控制器行。" +
          "要接通 `cuaAccess/*`，得把那个上游控制器装成一行（或另写一份 `cuaAccess` 的承载者）；" +
          "在那之前这一组只给这条错误，不静默、也不塞替身。",
      );
    }
    return instance;
  }
}

/**
 * 判一个值是不是上游 `CuaAccess`（本行用到的那几个成员都可调用）。
 *
 * 按**用到的成员**判而不是 `instanceof`：`ctx.get` 回的是 cordis 的 traceable Proxy，`instanceof` 会失败。
 * @param value - 取到的实例。
 * @returns 是上游那份面时为 `true`。
 */
function isCuaAccess(value: unknown): value is CuaAccess {
  if (typeof value !== "object" || value === null) return false;
  return (
    typeof Reflect.get(value, "applications") === "function" &&
    typeof Reflect.get(value, "requestPermission") === "function" &&
    typeof Reflect.get(value, "systemStatus") === "function"
  );
}
