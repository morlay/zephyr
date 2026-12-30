// `@Tool(options)`：声明数据进装饰器参数（名字 / 说明 / 参数表 / 输出），`execute` 是**行实例上的方法**——
// 装配期按**行的 scope** 注册（`@AgentScoped()` 的行 → 那个 agent 的工具层，根行 → 根层），行卸载即撤销。
//
// 判据用一个按 scope 分层的假工具面（层键 = `scopeOf(读它的 ctx)`，与上游 `ToolsService` 同一口径）：
// 根行进根层、同一行装进两个 agent 各进各的层（同名不冲突）、注入字段在 `execute` 里可读、卸载只撤自己那层、
// 叠两个 `@Tool` 抛错、漏写 `execute` 编译期报错。
import { Context as CordisContext } from "@deepseek-ai/cordis/src/context.ts";
import { Service } from "@deepseek-ai/cordis/src/service.ts";
import {
  createScope,
  scopeOf,
  AgentScopedRowsDefault,
  Tool,
  type ToolOptions,
} from "@morlay/dsh-agent";
import { AgentScoped, Tools, type ToolDefinition } from "@morlay/dsh-agent/contract";
import { bootstrapApplication, inject, Injectable, type Context } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";

/**
 * 值是不是可按属性读的对象。
 * @param value - 候选值。
 * @returns 是不是对象（函数也算）。
 */
function isObjectLike(value: unknown): value is object {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}

/**
 * 值能不能当本包的 `Context` 用（cordis ctx 的加宽面：`get` / `plugin` 都在）。
 * @param value - 候选值。
 * @returns 是不是本包的 ctx。
 */
function isAppContext(value: unknown): value is Context {
  return (
    isObjectLike(value) &&
    typeof Reflect.get(value, "get") === "function" &&
    typeof Reflect.get(value, "plugin") === "function"
  );
}

/**
 * 把 cordis 的 ctx 当本包的 `Context` 用（运行期本来就是同一个对象）。
 * @param value - cordis ctx。
 * @returns 本包的 ctx。
 * @throws 它不是 cordis ctx。
 */
function appContextOf(value: unknown): Context {
  if (!isAppContext(value)) throw new TypeError("[spec] 不是 cordis ctx");
  return value;
}

/**
 * 按 ctx 绑定的假工具面：注册落在**读它的那个 ctx 的 scope 层**（`undefined` = 根层），
 * 同层同名冲突抛错（与上游 `tools.register` 同一句语义）。
 */
class ProbeTools extends Service {
  private readonly layers = new Map<unknown, Map<string, ToolDefinition>>();

  /** @param ctx - 这个假服务注册在哪棵树上（装配器那份值条目注册在应用根）。 */
  constructor(ctx: CordisContext) {
    super(ctx, "tools");
  }

  /**
   * 注册一件工具到当前这一层。
   * @param tool - 工具定义。
   * @returns 撤销这次注册的函数。
   * @throws Error 这一层已经有同名工具。
   */
  register(tool: ToolDefinition): () => void {
    const layer = this.layerFor(scopeOf(appContextOf(this.ctx)));
    if (layer.has(tool.name)) {
      throw new Error(`tool "${tool.name}" is already registered in this scope`);
    }
    layer.set(tool.name, tool);
    return () => {
      if (layer.get(tool.name) === tool) layer.delete(tool.name);
    };
  }

  /**
   * 这一层注册着的工具名（`undefined` = 根层）。
   * @param scope - scope 键。
   * @returns 工具名清单。
   */
  namesOn(scope: unknown): string[] {
    return [...(this.layers.get(scope)?.keys() ?? [])];
  }

  /**
   * 这一层里的某件工具定义。
   * @param scope - scope 键。
   * @param name - 工具名。
   * @returns 工具定义，或 `undefined`。
   */
  definitionOn(scope: unknown, name: string): ToolDefinition | undefined {
    return this.layers.get(scope)?.get(name);
  }

  /**
   * 取（没有就建）一层。
   * @param scope - scope 键。
   * @returns 这一层的表。
   */
  private layerFor(scope: unknown): Map<string, ToolDefinition> {
    const existing = this.layers.get(scope);
    if (existing !== undefined) return existing;
    const created = new Map<string, ToolDefinition>();
    this.layers.set(scope, created);
    return created;
  }
}

/** 工具行 `execute` 里要读的假服务：证明注入字段在实例方法里可用。 */
@Injectable()
abstract class ProbeDep {
  /**
   * 读一个值。
   * @returns 固定值。
   */
  abstract read(): string;
}

/** 假服务的实现。 */
@Injectable()
class ProbeDepDefault extends ProbeDep {
  override read(): string {
    return "dep-value";
  }
}

/**
 * 造一份工具声明（`@Tool(options)` 的入参）。
 * @param name - 工具名。
 * @returns 声明数据。
 */
function optionsOf(name: string): ToolOptions {
  return {
    name,
    description: `probe tool ${name}`,
    parameters: {},
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: JSON.stringify(value) }],
    },
  };
}

/** per-agent 的工具行：同一个类被每个 agent 各装一份。 */
@AgentScoped()
@Tool(optionsOf("probe_tool"))
@Injectable()
class ScopedToolRow {
  private readonly dep = inject(ProbeDep);

  /**
   * 执行体读注入字段（不是从 ctx 里手取）。
   * @returns 注入到的依赖给的值。
   */
  async execute(): Promise<string> {
    return this.dep.read();
  }
}

/** 根行：注册进根层。 */
@Tool(optionsOf("root_probe_tool"))
@Injectable()
class RootToolRow {
  private readonly dep = inject(ProbeDep);

  /**
   * 执行体读注入字段。
   * @returns 注入到的依赖给的值。
   */
  async execute(): Promise<string> {
    return this.dep.read();
  }
}

/** 声明齐、没有 `execute` 的类（漏写 `execute` 的类型判据用）。 */
@Injectable()
class NoExecuteRow {}

/**
 * 造一个裸 ctx（假服务注册在它上面：与应用根同名不撞）。
 * @returns 这个 ctx（测试结束自动销毁）。
 */
function freshContext(): CordisContext {
  const ctx = new CordisContext();
  onTestFinished(() => ctx.fiber.dispose());
  return ctx;
}

/**
 * 跑一件工具定义的 `execute`（参数与执行上下文按空壳给：这几个用例的 `execute` 只读注入字段）。
 * @param definition - 工具定义。
 * @returns `execute` 的返回值。
 */
async function runTool(definition: ToolDefinition | undefined): Promise<unknown> {
  if (definition === undefined) throw new Error("[spec] 这一层没有那件工具");
  // oxlint-disable-next-line typescript/unbound-method -- `execute` 是定义对象上的方法，这里刻意绑回定义（与上游执行器同一调法）
  return Reflect.apply(definition.execute, definition, [{}, {}]);
}

describe("@Tool 的登记", () => {
  test("根行注册进根层；注入字段在 execute 里可读", async () => {
    const probeTools = new ProbeTools(freshContext());
    const app = await bootstrapApplication({
      providers: [
        { provide: Tools, useValue: probeTools },
        ProbeDepDefault,
        AgentScopedRowsDefault,
        RootToolRow,
        ScopedToolRow,
      ],
    });
    onTestFinished(() => app.dispose());

    expect(probeTools.namesOn(undefined), "根行注册进根层").toContain("root_probe_tool");
    expect(probeTools.namesOn(undefined), "scoped 行不在根层").not.toContain("probe_tool");
    expect(
      await runTool(probeTools.definitionOn(undefined, "root_probe_tool")),
      "execute 读得到注入字段",
    ).toBe("dep-value");
  });

  test("同一 scoped 行装进两个 agent 各进各的层、不冲突；卸载只撤自己那层", async () => {
    const probeTools = new ProbeTools(freshContext());
    const app = await bootstrapApplication({
      providers: [
        { provide: Tools, useValue: probeTools },
        ProbeDepDefault,
        AgentScopedRowsDefault,
        RootToolRow,
        ScopedToolRow,
      ],
    });
    onTestFinished(() => app.dispose());

    const rows = app.get(AgentScopedRowsDefault);
    const agentA = { name: "agent-a" };
    const agentB = { name: "agent-b" };
    const scopeA = createScope(appContextOf(app.ctx), agentA);
    const scopeB = createScope(appContextOf(app.ctx), agentB);
    onTestFinished(() => scopeA.dispose());
    onTestFinished(() => scopeB.dispose());

    await rows.install(appContextOf(scopeA.ctx));
    // 第二个 agent 再装同一行：同名工具只在这一层判冲突，不撞根层也不撞别的 agent。
    await rows.install(appContextOf(scopeB.ctx));

    expect(probeTools.namesOn(agentA), "agent A 的工具层里看得到").toContain("probe_tool");
    expect(probeTools.namesOn(agentB), "agent B 的工具层里看得到").toContain("probe_tool");
    expect(probeTools.namesOn(undefined), "根层仍没有它").not.toContain("probe_tool");
    expect(
      await runTool(probeTools.definitionOn(agentA, "probe_tool")),
      "per-agent 行的 execute 也读得到注入字段",
    ).toBe("dep-value");

    // 卸载一个 agent 的层：只撤这一层的注册，另一个 agent 与根层不受影响。
    await scopeA.dispose();
    expect(probeTools.namesOn(agentA), "卸载即撤销").toEqual([]);
    expect(probeTools.namesOn(agentB), "别的 agent 不受影响").toContain("probe_tool");
    expect(probeTools.namesOn(undefined), "根层也不受影响").toContain("root_probe_tool");
  });

  test("叠两个 @Tool 抛错：一个类只叠一个 @Tool，多个工具拆成多个行类", () => {
    const options = optionsOf("double_probe_tool");
    expect(() => {
      @Tool(options)
      @Tool(options)
      @Injectable()
      class DoubleToolRow {
        /**
         * 最小执行体。
         * @returns 固定值。
         */
        async execute(): Promise<string> {
          return "double";
        }
      }
      return DoubleToolRow;
    }).toThrow(/一个类只叠一个 @Tool；多个工具拆成多个行类/u);
  });

  test("叠在 @Tool 行的子类上同样抛错（标记沿原型链读）", () => {
    expect(() => {
      @Tool(optionsOf("subclass_probe_tool"))
      @Injectable()
      class SubToolRow extends RootToolRow {}
      return SubToolRow;
    }).toThrow(/一个类只叠一个 @Tool；多个工具拆成多个行类/u);
  });

  test("漏写 execute：装饰器的类型约束在编译期报", () => {
    // @ts-expect-error -- `NoExecuteRow` 没有 `execute` 方法：`@Tool` 的约束（`ToolExecute`）不接受它
    @Tool(optionsOf("no_execute_tool"))
    @Injectable()
    class MissingExecuteRow extends NoExecuteRow {}
    return MissingExecuteRow;
  });
});
