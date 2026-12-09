// setting 的**数据面**：`settings.toml` 的读写与端点。
//
// 这里**不装任何 LLM provider**：那是 `@morlay/dsh-agent` 的装配。设置机制（schema 注册表、
// 配置文档）在 `@morlay/zephyr-app`；各域自己注册自己的设置项（主题、开发者工具偏好、LLM 行）。
//
// **不聚合 `./contract`**：包根带的是服务实现与装配函数，都拖宿主依赖；消费方要契约只走
// `@morlay/dsh-setting/contract`，否则引一次包根就把宿主实现带进前端 bundle。
export * from "./setting.service.ts";
// 整份文档读口的适配行（`SettingDocumentSource` → `SettingDefault` 的同一份文档）：装配面要装它。
export * from "./setting-document.service.ts";
// `modelController` 的适配行（上游 `@deepseek-ai/dsh-api-settings-controller` 的 `ModelController`）：
// `models/*` 的端点行注入它转发，模型选择器读的就是它发布的模型目录。
export * from "./model-controller.service.ts";
export * from "./setting-loader.service.ts";
// `setting-view.ts` 的读写原语（`effectiveValueOf` / `setPath` / `namespaceOf` …）：
// 宿主侧的端点与别的域都用它们，是这一域公共词汇的一部分。
export * from "./setting-view.ts";
// 设置项的声明与挂载模板：属**设置机制**（本包自己的 `settingRow` 与外部使用者共用这一份）。
export { SettingDeclaration, settingRow } from "./setting.decorator.ts";
