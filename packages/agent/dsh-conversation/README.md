# @morlay/dsh-conversation

对话域的整装入口：宿主半装齐会话端点（会话 / 会话引用 / 文件引用 / 工具结果 / 标题 / 交付物），浏览器半装齐会话界面
（侧栏、主视图、输入区、设置页、权限与批准、交付物）。本包只做场景聚合，不产生领域能力。

## 安装

```sh
pnpm add @morlay/dsh-conversation
```

## 快速上手

两半各一行，行与行的先后由入口内部组合，调用方不按顺序手拼；换掉某一行用 `without(<实现类>)`。

```ts
// 宿主半
import { bootstrapApplication, without } from "@morlay/zephyr";
import { SessionDataDefault, SessionQuerySqlite } from "@morlay/dsh-session";
import { provideConversationServer } from "@morlay/dsh-conversation/server";

await bootstrapApplication({
  providers: [
    ...provideConversationServer(without(SessionQuerySqlite), without(SessionDataDefault)),
  ],
});
```

```ts
// 浏览器半
import { bootstrapClient } from "@morlay/zephyr-app/ui";
import { provideConversationUi } from "@morlay/dsh-conversation/ui";

await bootstrapClient({ providers: [...provideConversationUi()] });
```

## 配置

- **`ui-chat` / `ui-settings-general` 的宿主默认值** _设置命名空间_：`ClientRowSettingsDefaults` 注册这两个命名空间的 `Config` 并给装配层默认值；用户改过的值落在 `<dataDir>/settings.toml`。
- **标题** _实现类配置_：标题服务与首条提示的 LLM 标题各一行，默认值在实现类里，用 `configure(SessionTitleDefault, …)` 覆盖。
- **数据面** _装配取舍_：默认自带 store / 投影 / 查询三份 root；换 RDB 就在装配面 `without(SessionQuerySqlite)`。

## 对外入口

1. `./server`：宿主半整装入口 `provideConversationServer(…features)`；`provideSessionRemote()` / `provideApiSession()` / `provideSessionReference()` 只装宿主面的一部分栈。
2. `./ui`：浏览器半整装入口 `provideConversationUi()`。
3. `.`（包根）：宿主侧的行与实现类，供别的包拼「够用的数据面」。
4. `./endpoint`：远端组的形状——`sessionStatus` / `fileReferences` / `sessionReferenceResolver` / `sidechat` / `toolResults`（`session` 组的形状来自会话域契约；`toolResults` 是本仓自造的 wire 组）。
5. `./contract`：契约面（`SessionController` / `FileReferences` 等令牌）；`./testing`：测试夹具。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）；浏览器半要 React 渲染栈（`@morlay/zephyr-ui` 与上游 `dsh-client-ui-*`）。
- 装配顺序：宿主半的依赖域（agent / 附件 / 上传 / 工作区 / 沙箱）经依赖表（上游名 → 令牌）声明，顺序由依赖边定。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
