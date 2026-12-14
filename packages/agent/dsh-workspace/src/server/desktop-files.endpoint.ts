// `desktopFiles` 组的**宿主实现**：继承 `endpoint/` 的契约类，转发到上游 `DesktopFiles`。
//
// 为什么需要这一行：`RemoteGroupsHost` 只认我们自己标了 `@RemoteGroup()` 的宿主实例，上游没有这份标记，
// 所以「装上游插件」不等于「这一组在 wire 上有执行面」——少了它，浏览器调 `desktopFiles/open` 是 404
// （`remote.desktopFiles` 那一面照样能挂出来，装配期看不出来）。
//
// 本行不重写任何行为：上游 `@deepseek-ai/dsh-api-workspace-files` 的 `DesktopFiles` 服务（由 `WorkspaceFiles`
// 构造里 `ctx.plugin(DesktopFiles, config)` 发布）已经做了路径校验、原生握手与错误码，这里只做身份对齐：
// 三个方法的 wire 面与上游签名一对一（`open` / `applications` 要 `AbortSignal`，unary 的 wire 由
// `registerRemoteGroup` 按最后一个形参名 `signal` 补一个真的）。
import type {
  DesktopFileOpenRequest,
  DesktopFileOpenValue,
} from "@deepseek-ai/dsh-api-workspace-files/types";
import type { NativeFileApplication } from "@deepseek-ai/dsh-native-command/types";
import { inject, Injectable } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { DesktopFiles } from "@morlay/dsh-workspace/contract";
import { DesktopFilesEndpoint } from "@morlay/dsh-workspace/endpoint";

/**
 * 进程内直接调用（装配期的探针、用例）没有取消方时给的信号：**永不 abort**。
 *
 * 与框架里 `registerRemoteGroup` 的口径一致：上游方法声明了 `signal` 就必须拿到一个真的 `AbortSignal`
 * （`verifyDesktopPath(request.path, signal)` 会一路传下去），给 `undefined` 就是那条
 * `Cannot read properties of undefined`。
 * @returns 永不 abort 的信号。
 */
const signalOf = (): AbortSignal => new AbortController().signal;

/** `desktopFiles` 组的宿主实现（wire 面只有三个方法，与上游 trim 过的同一份声明）。 */
@RemoteGroup()
@Injectable()
export class DesktopFilesEndpointRow extends DesktopFilesEndpoint {
  /**
   * 上游 `DesktopFiles`（`@Injectable({ name: "desktopFiles" })` 的投影契约）。
   *
   * **optional 是它的真实形态**：这一组没有自己的行——`desktopFiles` 由 `WorkspaceFilesDefault` 装上游
   * `WorkspaceFiles` 时在构造里 `ctx.plugin(DesktopFiles, config)` 发布成 cordis 服务名，装配器要到那一行
   * `mount` 之后才把「名字 → 令牌」对上（`adoptNamedServices`）。而必需注入的预检跑在**任何 onInit 之前**，
   * 那时这个名字还不存在，于是装配期会误报「没有提供者：desktopFiles」。
   * 缺省不静默：`face()` 在 `onInit` 里先触一次，装配期就报出该由谁提供（见那里的文案）。
   */
  private readonly desktopFiles = inject.optional(DesktopFiles);

  /**
   * 这一行的上游契约面。
   * @returns 上游 `DesktopFiles` 实例。
   * @throws Error 上游服务没发布（`WorkspaceFilesDefault` 不在清单里，或排在本行之后）。
   */
  private face(): DesktopFiles {
    if (this.desktopFiles === undefined) {
      throw new Error(
        "desktopFiles：上游 DesktopFiles 服务没有发布——`WorkspaceFilesDefault`（装上游 `WorkspaceFiles` 的那一行）" +
          "必须在同一份清单里并排在本行之前：`desktopFiles` 是它在构造里 `ctx.plugin(DesktopFiles, config)` 发布的",
      );
    }
    return this.desktopFiles;
  }

  /** 装配期就把「上游服务没发布」报出来，而不是等第一次请求。 */
  onInit(): void {
    this.face();
  }

  /**
   * 这个部署能不能把路径交给原生桌面。
   * @returns 能打开时为 `true`。
   */
  override async canOpen(): Promise<boolean> {
    return await Promise.resolve(this.face().canOpen());
  }

  /**
   * 校验一个路径并在宿主桌面上打开 / 在文件管理器里显示。
   * @param request - 路径与动作（`reveal` 或指定应用）。
   * @param signal - 调用方生命周期；没给就是永不 abort（见 {@link signalOf}）。
   * @returns 打开器的确认。
   */
  override async open(
    request: DesktopFileOpenRequest,
    signal?: AbortSignal,
  ): Promise<DesktopFileOpenValue> {
    return await this.face().open(request, signal ?? signalOf());
  }

  /**
   * 查这个路径当前的系统关联应用。
   * @param request - 宿主文件系统语法下的路径。
   * @param signal - 调用方生命周期；没给就是永不 abort（见 {@link signalOf}）。
   * @returns 应用名、图标与默认项（桌面打开不可用时为空）。
   */
  override async applications(
    request: { readonly path: string },
    signal?: AbortSignal,
  ): Promise<readonly NativeFileApplication[]> {
    return await this.face().applications(request, signal ?? signalOf());
  }
}
