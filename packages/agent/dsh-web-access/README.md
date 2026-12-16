# @morlay/dsh-web-access

联网访问：搜索与抓取两个后端、一个 `Web` 契约，以及给模型的 `web_search` / `web_fetch` 两条工具行。

## 安装

```sh
pnpm add @morlay/dsh-web-access
```

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideToolWeb, provideWebAccess } from "@morlay/dsh-web-access/server";

await bootstrapApplication({ providers: [...provideWebAccess(), ...provideToolWeb()] });
```

两行分开：`provideWebAccess()` 只是搜索与抓取两个后端，`provideToolWeb()` 才往 agent 栈里加工具行。

## 配置

- **`searchProvider` / `fetchProvider`** _字符串_：`provideWebAccess()` 给的值是 `ollama` 与 `http`；两个搜索后端都装着，`searchProvider` 在调用时解析。
- **`apiKeyEnv`** _环境变量名_：`WebSearchDeepseek` 读 `DEEPSEEK_API_KEY`，`WebSearchOllama` 读 `OLLAMA_API_KEY`；要换就用 `configure(实现类, patch)`。
- **抓取行为** _上游_：协议 / 长度 / 凭据检查、同源重定向、字节与字符上限、超时都在上游 `@deepseek-ai/dsh-web-fetch-http`，本包不叠加策略。

## 对外入口

1. `.`（包根）：`Web` 契约与 `WebDefault`、两个后端行 `WebSearchDeepseek` / `WebFetchHttp`，以及搜索后端 `WebSearchOllama` 与工具行 `ToolWeb`。
2. `./server`：`provideWebAccess()` / `provideToolWeb()`。
3. `./contract`：契约面；`./endpoint`：`web` 组的形状。
4. 模型面工具：`web_search` / `web_fetch`。

## 兼容性与要求

- 上游：`dsh >= 0.3.0-rc.3 < 0.3.1`（`engines`）。
- 上游 fetch 不做地址策略，抓内网地址在这里表现为连接失败。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
