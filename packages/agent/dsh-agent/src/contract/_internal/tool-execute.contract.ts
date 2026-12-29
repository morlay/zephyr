// 工具贡献的**执行面**与输出声明：`@Tool(options)` 的声明数据（名字、说明、参数表、输出）进装饰器参数，
// 只剩 `execute` 留在**行实例上**（它要读 `inject(...)` 字段，所以是实例方法而不是对象字面量里的方法）。
//
// 上游没有这个接口（上游只有 `defineTool` 的 options 与 `ToolDefinition`）：装饰器按它约束行类有 `execute`，
// 漏写就在编译期报。装饰器本体在包根（内部要调上游值 `defineTool`），声明数据用的词汇（参数 / 输出的
// schema DSL、执行上下文）在同层的上游词汇里转出。
import type { ToolOutputDefinition } from "@deepseek-ai/dsh-tools/src/contracts.ts";
import type {
  ContentBlock,
  ToolRunContext,
  ValueSchemaSpec,
} from "./agent-vocabulary.contract.ts";

/** 工具执行体返回的规范值（上游 `JsonValue`；从上游 `render` 的 value 位取，不另开一条上游依赖边）。 */
export type ToolResultValue = Parameters<ToolOutputDefinition["render"]>[1];

/**
 * 一件工具的输出声明：规范输出的 schema 与模型面渲染（写在 `@Tool(options)` 的 `output` 里）。
 * @typeParam Args - 这个工具的参数类型（默认按名字表读）。
 */
export interface ToolContributionOutput<Args = Record<string, unknown>> {
  /** 规范输出的 schema（校验 `execute` 返回的每个值）。 */
  readonly schema: ValueSchemaSpec;
  /**
   * 把规范输出渲染成模型面内容。
   * @param args - 已校验的参数。
   * @param value - 已校验的规范输出值。
   * @returns 模型面内容块。
   */
  render(args: Args, value: ToolResultValue): ContentBlock[];
}

/**
 * 工具贡献的执行面：行类上的 `execute` 方法（`@Tool(options)` 约束行类有它）。
 *
 * 它是**行实例上的方法**，所以 `this` 是行实例——`inject(…)` 字段在它里面可读。
 * @typeParam Args - 这个工具的参数类型（默认按名字表读）。
 */
export interface ToolExecute<Args = Record<string, unknown>> {
  /**
   * 执行；返回 `output.schema` 声明的规范值。
   * @param args - 已校验的参数。
   * @param exec - 这次调用的身份、取消信号与上下文。
   * @returns 规范输出值。
   */
  execute(args: Args, exec: ToolRunContext): Promise<ToolResultValue>;
}
