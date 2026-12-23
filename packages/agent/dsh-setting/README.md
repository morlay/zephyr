# @morlay/dsh-setting

设置文档 `<dataDir>/settings.toml` 的数据面：读写服务、设置项声明模板，以及 `settings/*` / `credentials/*` / `models/*`
三组端点。设置机制（schema 注册表、配置文档）在 `@morlay/zephyr-app`；本包不装任何 LLM provider。

## 安装

```sh
pnpm add @morlay/dsh-setting
```

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideSetting } from "@morlay/dsh-setting/server";

await bootstrapApplication({ providers: [...provideSetting()] });
```

`models/*` 那一组要 agent 域的 `llm` / `agentDefaultModel` 先就位，所以 `provideSetting()` 排在它们之后。

## 配置

- **`<dataDir>/settings.toml`** _TOML_：唯一落盘载体，一个命名空间一节；用户层只存相对默认值的差异，减到空就把这一节删掉。
- **命名空间的四个数据位**：`value`（生效值 = schema 默认 ⊕ 装配层 ⊕ 用户层）、`base`（装配层给的默认）、`user`（用户写过的层，没写过就没有这个键）、`secrets`（密钥位置与「有没有值」）。
- **密钥只写不读**：`value` / `base` / `user` 都过一遍 `redactSecrets`，界面靠 `secrets` 显示「已设置 / 未设置」。
- **`null` 与多行字符串** _编码_：`null` 写成哨兵表 `{ "$zephyr:null" = true }`，读回还原成 `null`；含换行的字符串写成多行 `"""…"""`。
- **坏文件不挡启动**：解析失败退到空文档并往 stderr 打一条；旧的 `settings.json` 不读、不迁、不删。
- **数组字段整体替换**：`models` 这类数组不做元素级合并，落盘就是整表。

## 对外入口

1. `.`（包根）：服务实现（`SettingDefault` / `SettingDocumentDefault` / `ModelControllerRow` / `SettingLoader`）、读写原语（`effectiveValueOf` / `setPath`）、声明模板（`SettingDeclaration` / `settingRow`）。
2. `./server`：装配函数 `provideSetting()` 与 `models` 组的宿主行 `ModelsEndpointRow`。
3. `./endpoint`：三组端点的形状——`settings` / `credentials` / `models`。
4. `./contract`：三份生成的控制器契约——`settingsController` / `credentialsController` / `modelController`（生成器从上游 `@deepseek-ai/dsh-api-settings-controller` 投影）。

## 兼容性与要求

- 上游：`dsh >= 0.4.0-alpha.1 < 0.4.1`（`engines`）；TOML 的编码规则来自 `@morlay/zephyr-app` 的 `parseToml` / `stringifyToml`，本包不带第二份。

## 链接

- 维护者看[能力层的维护手册](../AGENTS.md)：开发命令、目录与分层、记录在哪。
- 许可：[MIT](../../../LICENSE)。
