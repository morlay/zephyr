// `web` 组的**宿主行**：继承 `endpoint/` 的契约类，转发到上游 `Web` 契约。
//
// 为什么需要这一行：`RemoteGroupsHost` 只认我们自己标了 `@RemoteGroup()` 的宿主实例，上游 `WebRuntime`
// 没有这份标记。`provideWebAccessServer()` 里那一行 `WebDefault`（`fromCordis(Web, WebRuntime)`）只把上游插件
// 装起来、发布 `web` 服务，`remote.web` 那一面照样挂得出来——但浏览器调 `web/listProviders` 是 404，
// 装配期完全看不出来。
//
// 这一行不重写行为：provider 目录由上游 `WebRuntime` 维护（`registerSearchProvider` / `registerFetchProvider`），
// 这里只做身份对齐，方法名 / wire 名 / 形参都由契约定（`@RemoteGroup()` 不写名字，组名沿原型链取）。
import type { WebProviderList } from "@deepseek-ai/dsh-web/types";
import { inject, Injectable } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";
import { Web } from "@morlay/dsh-web-access/contract";
import { WebEndpoint } from "@morlay/dsh-web-access/endpoint";

/** `web` 组的宿主实现（wire 面只有一个 `listProviders`）。 */
@RemoteGroup()
@Injectable()
export class WebEndpointRow extends WebEndpoint {
  /**
   * 上游 `Web`（`@Injectable({ name: "web" })` 的投影契约）。
   *
   * **必需注入成立**：`web` 这个服务名由同一份清单里的 `WebDefault` 发布（它 `extends Web`，令牌就是契约），
   * 装配器构造期就会把令牌登记进表，预检因此不会误报——与 `desktopFiles` 那种「上游在自己的构造里
   * 才 `ctx.plugin` 发布」的形态不同（那一行只能 `inject.optional`）。
   */
  private readonly web = inject(Web);

  /**
   * 可用的搜索 / 抓取后端目录（UI 的「联网」设置页读它）。
   * @returns 上游那份目录（裸值，不包 `RemoteResult`：桥与客户端面各包一层）。
   */
  override async listProviders(): Promise<WebProviderList> {
    return this.web.listProviders();
  }
}
