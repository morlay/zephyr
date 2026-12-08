// **手写契约的转出口**（人维护，不在生成清单里）。
//
// 这里住的是**生成器产不出来的**契约——它们不是上游服务面的投影，而是本仓自造的端口与机制：
//   - `command-catalog.ts`：`commands/list` 的只读目录（「某会话能看见什么」与「谁能注册命令」是两件事）；
//   - `command-runner.ts`：`commands/execute` 的执行端口（返回结算值，不是 `void`）。
//   - `command-contribution.ts`：本仓自造的贡献形状（`name` / `description` / `handler`）。上游没有这个类型
//     （`CommandDefinition` 的必填字段是它对齐的基准，不是它的出处），生成器没有可投影的声明。
//   - `command.decorator.ts`：`@Command()` 的登记机制（装饰器返回子类、装配期登记、行卸载即撤销）。
//     它是**机制实现**，不是「上游声明的投影」——投影只描述形状，产不出登记时机。
//   - `command-brand.ts`：`CommandId` / `CommandDefinitionId` 的**铸造器**。上游把它们按值转出在**包根**
//     （宿主运行时面），契约面按值转出就会把宿主树拖进浏览器 bundle；类型的 home 仍是生成物
//     `commands.brand.ts`，这里只补那一支运行期的纯 cast。
//   - （`command-entry.ts` 已删：那三条是 `dsh-commands` 的纯词汇，`typeReexports` 也已下线，词汇的 home 就是
//     上游自己的 `types` / 包根——本面只投影服务（`Commands`），不再转出词汇。）
export * from "./command-brand.ts";
export * from "./command-catalog.ts";
export * from "./command-contribution.ts";
export * from "./command-runner.ts";
export * from "./command.decorator.ts";
