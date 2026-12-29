// scoped 行的注入：**按 ctx 绑定的服务**（cordis `Service`）注入到 scoped 行时拿到这一层的面，
// 根行仍拿根面（原值，不包装）。
//
// 判据：一个按 ctx 绑定的假服务，读自己的 `this.ctx` 记一笔——根行看到的是它定义处那个 ctx，
// scoped 行看到的是这一行的 ctx（服务上的登记因此落在这一层）。
import { Context as CordisContext } from "@deepseek-ai/cordis/src/context.ts";
import { Service } from "@deepseek-ai/cordis/src/service.ts";
import {
  bootstrapApplication,
  inject,
  Injectable,
  rootContextKey,
  ScopedRows,
  type Context,
} from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { isObjectLike, propertyOf } from "../compat/shape.ts";

/** 本 spec 的分类键（装配器只认 symbol，不解释它的含义）。 */
const ScopeDemo = Symbol.for("test.scope.injection");

/**
 * 这个 ctx 是不是某个 cordis 树自己的根（`ctx[rootContextKey] === ctx`）。
 * @param ctx - 候选 ctx。
 * @returns 是不是根 ctx。
 */
function isRootCtx(ctx: unknown): boolean {
  return isObjectLike(ctx) && propertyOf(ctx, rootContextKey) === ctx;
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
 * 造一个裸 ctx（模拟一层 scope：本包不认识它的含义）。
 * @returns 这个 ctx（测试结束自动销毁）。
 */
function freshContext(): CordisContext {
  const ctx = new CordisContext();
  onTestFinished(() => ctx.fiber.dispose());
  return ctx;
}

/**
 * 假服务的契约：`@Injectable({ name })` 把它指向上游别名（与上游服务同名的那一档）。
 */
@Injectable({ name: "scope-probe" })
abstract class ScopeProbe {
  /**
   * 记一次登记（`this.ctx` 就是读到服务那件事发生时的 ctx）。
   * @param name - 登记的名字。
   */
  abstract register(name: string): void;
}

/** 一次登记留下的记录：谁调的、调用时服务看到的 ctx 是什么。 */
interface Registration {
  readonly name: string;
  readonly ctx: unknown;
}

/**
 * 按 ctx 绑定的假服务：cordis `Service` 的属性读会按读它的 ctx 换个面（`this.ctx` 是那个 ctx）。
 * 它注册在**自己那棵树**上（构造时给的那个 ctx），装配器那份值条目注册在应用根上。
 */
class ProbeService extends Service {
  readonly registrations: Registration[] = [];

  /** 定义处的 ctx：不重绑时 `this.ctx` 就是它。 */
  readonly defineCtx: unknown;

  /** @param ctx - 这个假服务注册在哪棵树上。 */
  constructor(ctx: CordisContext) {
    super(ctx, "scope-probe");
    this.defineCtx = ctx;
  }

  /**
   * 记一次登记。
   * @param name - 登记的名字。
   */
  register(name: string): void {
    this.registrations.push({ name, ctx: this.ctx });
  }
}

/** 根行：注入假服务，装配期记一笔。 */
@Injectable()
class RootProbeRow {
  private readonly probe = inject(ScopeProbe);

  /** 装配期记一笔。 */
  onInit(): void {
    this.probe.register("root");
  }
}

/** scoped 行：装进哪个 scope 的 ctx，注入的面就属于哪一层。 */
@Injectable({ scope: ScopeDemo })
class ScopedProbeRow {
  private readonly probe = inject(ScopeProbe);

  /** 装配期记一笔。 */
  onInit(): void {
    this.probe.register("scoped");
  }
}

describe("scoped 行的注入按行 ctx 绑定", () => {
  test("根行拿根面、scoped 行拿这一层的面（同一个令牌，两次 install 各自落在自己那层）", async () => {
    // 假服务注册在自己那棵树上：装配器按值条目注册到应用根时不会撞名。
    const probe = new ProbeService(freshContext());
    const app = await bootstrapApplication({
      providers: [{ provide: ScopeProbe, useValue: probe }, RootProbeRow, ScopedProbeRow],
    });
    onTestFinished(() => app.dispose());

    const root = probe.registrations.at(-1);
    expect(root?.name, "根行在装配期就登记了").toBe("root");
    expect(root?.ctx, "根行拿到的是根面：this.ctx 仍是它定义处的 root").toBe(probe.defineCtx);
    expect(isRootCtx(root?.ctx), "根面就是根 ctx 自己").toBe(true);

    const rows = app.get(ScopedRows);
    await rows.install(ScopeDemo, appContextOf(freshContext()));
    await rows.install(ScopeDemo, appContextOf(freshContext()));

    const scoped = probe.registrations.filter((entry) => entry.name === "scoped");
    expect(scoped, "两次 install 各装了一行").toHaveLength(2);
    for (const entry of scoped) {
      expect(entry.ctx, "scoped 行拿到的是这一层的面，不是根面").not.toBe(probe.defineCtx);
      expect(isRootCtx(entry.ctx), "这一层的面不是根 ctx").toBe(false);
    }
    expect(scoped[0]?.ctx, "两次 install 的面彼此不同").not.toBe(scoped[1]?.ctx);
  });
});
