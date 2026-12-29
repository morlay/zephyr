// `@Tool(options)`：工具贡献的登记写法（`@Tool({ name, … })` + 行类上的 `execute` 方法，不手写 `tools.register`）。
//
// 形态照 `@Command()`：装饰器返回**子类**，构造期 `inject(Tools)`，`onInit` 把声明数据交上游 `defineTool`
// 造出定义、注册进**这一行的 scope**，`onDispose` 撤销。
//
// **声明数据进装饰器参数，`execute` 留在行实例上**：`name` / `description` / `parameters` / `output`（与 `host`
// 之类）是数据，写在 `@Tool(options)` 里；`execute` 是要读 `inject(…)` 字段的方法，写在类上——装饰器把它转发
// 回实例（`(args, exec) => this.execute(args, exec)`），`this` 因此是行实例。
//
// 与 `@Command()` 一样**每类一个具体装饰器**，不留通用注册入口（通用 `@Contribution(注册表)` 已否掉，
// 见 `packages/agent/.agents/designs/20261028-包内子域拆分与注册抽象.md`）。
//
// 住包根（与 `@McpClient` 同位置）：它内部要调上游 `defineTool` 的**值**，契约面不引上游运行时；
// 声明面（`ToolExecute` / `ToolContributionOutput` 与工具词汇）在契约面。
//
// 注册落点 = **行的 scope**：行是 `@AgentScoped()` 就注册进那个 agent 的工具层，是根行就注册进根层。
// 这一条不靠装饰器自己判 scope，靠框架层的注入语义——装进 scope 的行，注入到的按 ctx 绑定的服务是
// **这一层**的面（`this.ctx` 是该行的 ctx），`tools.register(...)` 落在这一层。
import { defineTool, type JsonValueSchemaSpec, type ValueSchemaSpec } from "@deepseek-ai/dsh-tools";
import { inject, Injectable, type Context } from "@morlay/zephyr";
import {
  Tools,
  type ParameterSchemaSpec,
  type ToolContributionOutput,
  type ToolExecute,
  type ToolHostMode,
} from "@morlay/dsh-agent/contract";

/**
 * 一件工具贡献的**声明数据**（写在 `@Tool(options)` 里）：名字、说明、参数表、输出与几个可选项。
 *
 * 字段名与上游 `defineTool` 的 options 一致；`execute` 不在里面——它是要读注入字段的**行实例方法**。
 */
export interface ToolOptions {
  /** 工具名（注册表里唯一）。 */
  readonly name: string;
  /** 给模型看的说明。 */
  readonly description: string;
  /** 参数表（隐式开放对象根；必填按每个参数的 `required: true` 标）。 */
  readonly parameters: ParameterSchemaSpec;
  /** 输出声明（schema + 模型面渲染）。 */
  readonly output: ToolContributionOutput;
  /** 执行体与机器绑定的方式（见上游 `ToolHostMode`）。 */
  readonly host?: ToolHostMode;
  /** 这次调用的协作式超时预算（毫秒）：不给就是没有期限。 */
  readonly timeoutMs?: number;
  /** 工具定义要延迟加载（见上游 `defineTool` 的 `deferLoading`）。 */
  readonly deferLoading?: true;
  /**
   * 与兄弟工具重名/并行的判据（纯函数，不依赖行实例的 `this`）。
   * @param args - 已校验的参数。
   * @returns 这次调用能不能并进并行组。
   */
  isConcurrencySafe?(args: Record<string, unknown>): boolean;
}

/**
 * 贡献类的构造面。
 *
 * 用 `any[]` 而不是 zephyr 的 `Newable`（`never[]`）：TS 的混入规则（TS2545）要求被 `extends` 的
 * 类型变量的构造是「单个 `any[]` rest 参数」，写成 `never[]` 或 `ConstructorParameters<T>` 都不认。
 */
// oxlint-disable-next-line typescript/no-explicit-any -- mixin 的构造签名必须是 `any[]`（TS2545），`never[]` 不被 `extends` 接受
type ToolClass<T> = new (...args: any[]) => T;

/**
 * `@Tool` 包装过的类打的标记（沿原型链读：子类上再叠一个也算重复）。
 *
 * 叠两个 `@Tool` 时外层子类会盖掉内层的 `release` 字段，内层那件工具的撤销面就丢了（卸载漏撤），
 * 所以在装饰器里当场判一次，不让它静默通过。
 */
const kToolProvider = Symbol.for("morlay.dsh-agent.tool-provider");

/** 行类自己写的生命周期（装饰器只包一层：有没有、是不是函数都在运行期判）。 */
interface RowHooks {
  readonly onInit?: (ctx: Context) => unknown;
  readonly onDispose?: () => unknown;
}

/**
 * 读行类原型上的两个生命周期钩子。
 * @param prototype - 行类的原型（混入签名的 `any`，逐字段判）。
 * @returns 存在的钩子（没有就是 `undefined`，调用点用 `?.call` 保住 `this`）。
 */
function rowHooksOf(prototype: unknown): RowHooks {
  const proto: object = Object(prototype);
  const onInit: unknown = Reflect.get(proto, "onInit");
  const onDispose: unknown = Reflect.get(proto, "onDispose");
  // 交出去的是**原型上的原函数**：调用点用 `?.call(this, …)` 保住实例 `this`（行读自己的注入字段）。
  return {
    ...(isCallable(onInit) ? { onInit } : {}),
    ...(isCallable(onDispose) ? { onDispose } : {}),
  };
}

/**
 * 判一个原型成员可调用（`typeof === "function"` 的收窄：`Function` 交不出调用签名）。
 * @param value - 原型上的成员。
 * @returns 是不是可调用。
 */
function isCallable(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

/**
 * 把声明的输出 schema 按「JSON 值」那一档交给 `defineTool`（类型上的放宽，运行期 schema 原样交出去）。
 *
 * 为什么需要：`defineTool` 的输出值类型按 schema 推断，而 `ToolOptions` 的 schema 声明是宽联合
 * `ValueSchemaSpec`——宽联合在 `NoInfer<O>` 下推不出值类型（落成 `never`）。规范值一律是 JSON 值，按
 * `{ type: "json" }` 声明的推断（`JsonValue`）是它的**超集**，放宽方向安全。
 * @param schema - 声明的输出 schema。
 * @returns 同一个 schema（按 `{ type: "json" }` 那一档的类型看）。
 */
function jsonValueSchemaOf(schema: ValueSchemaSpec): JsonValueSchemaSpec {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 类型放宽（JsonValue 是所有 JSON 值的超集），运行期值不变
  return schema as JsonValueSchemaSpec;
}

/**
 * 把行类声明成一件工具贡献：装配期注册进这一行的 `Tools` 面（`@AgentScoped()` 的行 → 该 agent 的工具层，
 * 根行 → 根层），行卸载时撤销注册。
 *
 * 声明数据写在装饰器参数里，执行体是类上的 `execute` 方法：
 *
 * ```ts
 * @AgentScoped()
 * @Tool({
 *   name: "some_tool",
 *   description: "…",
 *   parameters: { … },
 *   output: { schema: …, render: (_args, value) => […] },
 * })
 * @Injectable()
 * export class SomeTool {
 *   private readonly deps = inject(SomeContract);
 *   async execute(args, exec) { … }
 * }
 * ```
 *
 * **行类自己要写 `@Injectable()`（或继承契约）**：令牌与装配位置（`@AgentScoped()`）都从它的元数据来；
 * 不加 `@AgentScoped()` 就是根行，注册进根层。
 * **行类必须有 `execute` 方法**（`ToolExecute`）：漏写时装饰器的类型约束当场报错；它是行实例上的方法，
 * 所以 `inject(…)` 字段在它里面可读。
 * 装饰器自己的生命周期钩子会被保留：原类的 `onInit` 先跑，然后才注册工具；`onDispose` 先撤销再调原类的。
 *
 * **一个类只叠一个 `@Tool`**：叠两个时外层子类会盖掉内层的撤销面（卸载漏撤）。多个工具拆成多个行类；
 * 叠到已被 `@Tool` 包装过的类（含它的子类）上时装饰器当场抛错。
 * @param options - 这件工具的声明数据（名字、说明、参数表、输出与可选项）。
 * @returns 类装饰器（返回绑好装配期登记的 Provider 子类）。
 * @throws Error 这个类（或它的父类）已经被 `@Tool` 包装过；或声明不过 `defineTool` 的校验（装配期）。
 */
export function Tool(options: ToolOptions): <T extends ToolClass<ToolExecute>>(target: T) => T {
  return <T extends ToolClass<ToolExecute>>(target: T): T => {
    // 叠两个 `@Tool`（含叠在 `@Tool` 行的子类上）：外层会盖掉内层的 `release`，内层那件工具卸载时撤不掉。
    if (Reflect.get(target, kToolProvider) === true) {
      throw new Error(
        `[dsh-agent] ${target.name} 上叠了不止一个 @Tool：一个类只叠一个 @Tool；多个工具拆成多个行类`,
      );
    }
    // 行类自己写的生命周期：装饰器只**包一层**，不能把它吞掉。
    const hooks = rowHooksOf(target.prototype);

    // 不写构造：`ToolClass<T>` 的构造签名已经是「单个 `any[]` rest 参数」，`extends` 直接通过；
    // 再手写一个只转发的构造是冗余的（也会让 `no-useless-constructor` 报红）。
    class ToolProvider extends target {
      /** 这一行的工具面：构造期占位，装配期解析（`inject` 只在 Provider 自有的字段生效）。 */
      private readonly tools = inject(Tools);

      /** 这一件的撤销面：`onDispose` 里调一次，行卸载即从这一层的工具面里摘掉。 */
      private release: (() => void) | undefined;

      async onInit(ctx: Context): Promise<void> {
        await hooks.onInit?.call(this, ctx);
        // 声明数据交上游 `defineTool` 造定义；`execute` / `render` 都转发回**实例上的方法**（`this` 是行实例）。
        this.release = this.tools.register(
          defineTool({
            name: options.name,
            description: options.description,
            parameters: options.parameters,
            output: {
              schema: jsonValueSchemaOf(options.output.schema),
              render: (args, value) => options.output.render(args, value),
            },
            execute: (args, exec) => this.execute(args, exec),
            ...(options.host === undefined ? {} : { host: options.host }),
            ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
            ...(options.deferLoading === undefined ? {} : { deferLoading: options.deferLoading }),
            ...(options.isConcurrencySafe === undefined
              ? {}
              : { isConcurrencySafe: (args) => options.isConcurrencySafe?.(args) ?? false }),
          }),
        );
      }

      async onDispose(): Promise<void> {
        this.release?.();
        this.release = undefined;
        await hooks.onDispose?.call(this);
      }
    }

    // 令牌名沿用行类自己：`Injectable` 按类名取服务名，叫 `ToolProvider` 的话每件工具都会挤到同一个名字上。
    Object.defineProperty(ToolProvider, "name", { value: target.name });
    Object.defineProperty(ToolProvider, kToolProvider, { value: true });
    Injectable()(ToolProvider);
    // 子类实例就是 `T` 的实例（它 `extends target`）；TS 不认「类型变量的 `extends` 结果仍是 `T`」，
    // 这里是唯一的断言，且是就地收窄——不是先抹成 `unknown` 再转。
    return ToolProvider;
  };
}
