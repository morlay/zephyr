// DeepSeek 搜索后端：上游 `WebSearchDeepseekPlugin` 经 `fromCordis` 接管。
import * as WebSearchDeepseekPlugin from "@deepseek-ai/dsh-web-search-deepseek";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { DeepseekAuth } from "@morlay/dsh-auth/contract";
import { Web } from "@morlay/dsh-web-access/contract";

@Injectable()
export class WebSearchDeepseek extends fromCordis(WebSearchDeepseekPlugin, {
  deps: {
    web: Web,
    // 上游 0.2.3 起这条搜索后端也从 `ctx.deepseekAuth` 取凭据（`inject` 声明里有它）：显式交给它，
    // 装配顺序由这条依赖边定住（`provideAuth()` 要在 `provideWebAccessServer()` 之前）。
    deepseekAuth: DeepseekAuth,
  },
}) {}
