# @morlay/dsh-upload

浏览器文件上传的宿主面：上游 `FileUploads`（`fileUploads` 服务）的适配行。

## 安装

```sh
pnpm add @morlay/dsh-upload
```

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideUpload } from "@morlay/dsh-upload/server";

await bootstrapApplication({ providers: [...provideUpload()] });
```

## 配置

- **无用户向配置**：上传路由、命令回执解析器与会话事件观察都在上游 `FileUploads` 的构造里，本包只装行。
- **解析器是单槽** _上游语义_：同一份解析器重复登记直接抛错。
- **依赖** _按名字给_：`Agents` / `Attachments` / `Commands` / `Connection`，装配面把这些域排在前面。

## 对外入口

1. `./server`：装配函数 `provideUpload()`。
2. `.`（包根）：宿主行 `FileUploadStoreDefault`（浏览器半不许引包根）。
3. `./contract`：`FileUploads` 契约（`registerAgentResolver` / `upload` / `uploadStream` / `uploadImageStream` / `resolve` / `bindPrompt` / `retirePrompt`）与浏览器半的 `FileUploadClient`。
4. `./ui`：浏览器半装配函数 `provideFileUploadUi()` 与上传运行时 `FileUploadRuntime`。
5. 端点组：`fileUploads`。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
