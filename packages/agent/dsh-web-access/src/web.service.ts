import { WebRuntime } from "@deepseek-ai/dsh-web";
export { WebRuntime };
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Web } from "@morlay/dsh-web-access/contract";
import { SettingDeclaration as Setting, settingRow } from "@morlay/dsh-setting";

// `web` seam 的契约（provider 接口、请求/结果形状、错误类型）只在这里透出：
// 能力包依赖它写后端，不再直接 import 上游包。
export { WebError } from "@deepseek-ai/dsh-web";
export { Web } from "@morlay/dsh-web-access/contract";
export type {
  WebFetchProvider,
  WebFetchRequest,
  WebFetchResult,
  WebSearchProvider,
  WebSearchRequest,
  WebSearchResult,
  WebSearchSource,
} from "@deepseek-ai/dsh-web";

// `web` 命名空间（设置页「网页搜索与获取」卡片的 provider 选择：`searchProvider` / `fetchProvider`）
// 由 `@Setting` 声明：持久化值作运行期 config，schema 进设置注册表。
@Injectable()
@Setting({ ns: "web", config: WebRuntime.Config })
export class WebDefault extends settingRow(fromCordis(Web, WebRuntime)) {}
