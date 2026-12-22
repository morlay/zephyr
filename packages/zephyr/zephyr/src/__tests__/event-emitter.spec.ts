// 类型安全的事件：事件是 `EventEmitter` 的子类，同时是 `@Injectable()` 的 Provider。
//
// 判据是**编译期**：事件名写错、参数个数不对、参数类型不符，都编不过；
// 运行期验"真的送达了""退订生效""未装配时明确报错"，以及作用域派发（`withScope(carrier)` 把载体
// 放进 cordis 的 thisArg 位：带 scope 标签的监听者按它过滤、untagged 照收）。
import { Context as CordisContext } from "@deepseek-ai/cordis/src/context.ts";
import { bootstrapApplication, EventEmitter, Injectable } from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { callableOf } from "../compat/shape.ts";

/** 无参事件。 */
class SessionFlush extends EventEmitter {
  constructor() {
    super("test/session-flush");
  }
}

/** 多参事件：参数表 `[string, number]`。 */
class SessionStatus extends EventEmitter<[string, number]> {
  constructor() {
    super("test/session-status");
  }
}

/** 事件的宿主：事件作为**字段**声明，`$` 后缀统一表示"这是个事件"。 */
@Injectable()
class Policy {
  readonly flush$ = new SessionFlush();

  readonly status$ = new SessionStatus();
}

/**
 * 起一个装了这两个事件的 app。
 * @returns 宿主实例（`flush$` / `status$` 已绑定本行 ctx）。
 */
async function boot(): Promise<Policy> {
  // 事件不是令牌：它们作为字段声明在宿主上（`flush$` / `status$`），不进 providers。
  const app = await bootstrapApplication({ providers: [Policy] });
  onTestFinished(() => app.dispose());
  return app.get(Policy);
}

/** 监听者 ctx 上的 scope tag（上游 `createScope` 打的也是这样一个符号键）。 */
const kTag = Symbol("spec.scope-tag");

/**
 * 造一个与上游 `scopeTarget` 同口径的载体：无 tag 的监听者照收，带 tag 的只在 tag 命中时收。
 * @param key - 这次派发归属的 tag。
 * @returns 载体（只当 thisArg 用）。
 */
function carrierOf(key: symbol): object {
  return {
    [CordisContext.filter]: (ctx: object): boolean => {
      const tag = Reflect.get(ctx, kTag);
      return tag === undefined || tag === key;
    },
  };
}

/**
 * 在一个 ctx 上订阅（按名字反射调 `ctx.on`：cordis 的 `Events` 增强不在本包的 program 里）。
 * @param ctx - 监听者归属的 ctx（它带什么 tag 决定它收不收得到载体派发）。
 * @returns 订阅函数。
 */
function subscriberOf(ctx: object): (name: string, listener: () => void) => void {
  const on = callableOf(ctx, "on");
  if (on === undefined) throw new TypeError("[spec] ctx 上没有 on");
  return (name, listener) => {
    on(name, listener);
  };
}

describe("EventEmitter", () => {
  test("参数表逐事件独立：多参事件按实参顺序送达", async () => {
    const { status$ } = await boot();
    const got: Array<[string, number]> = [];
    status$.on((id, running) => {
      // 类型来自事件本身：`id` 是 `string`、`running` 是 `number`。
      got.push([id, running]);
    });

    status$.emit("s1", 1);
    expect(got).toEqual([["s1", 1]]);
  });

  test("无参事件与多参事件互不干扰", async () => {
    const { flush$, status$ } = await boot();
    let flushed = 0;
    const seen: string[] = [];
    flush$.on(() => {
      flushed += 1;
    });
    status$.on((id) => seen.push(id));

    status$.emit("s1", 0);
    flush$.emit();
    status$.emit("s2", 2);

    expect(flushed, "无参事件只收到自己那次").toBe(1);
    expect(seen, "多参事件按顺序收到").toEqual(["s1", "s2"]);
  });

  test("退订之后不再送达", async () => {
    const { flush$ } = await boot();
    let count = 0;
    const off = flush$.on(() => {
      count += 1;
    });
    flush$.emit();
    off();
    flush$.emit();
    expect(count).toBe(1);
  });

  test("没装进装配清单的事件：派发明确报错，但装配前就能设载体（只存字段）", () => {
    // 只有 Provider 实例才由 DI 填 `bus`；直接 `new` 出来的对象里它还是注入占位符。
    const orphan = new SessionFlush();
    expect(() => {
      orphan.emit();
    }).toThrow();
    expect(orphan.withScope(carrierOf(Symbol("spec.scope.a"))), "装配前设载体只存字段").toBe(
      orphan,
    );
    expect(() => {
      orphan.emit();
    }).toThrow(/在装配完成前被使用/u);
  });

  test("参数个数与类型编不过（`@ts-expect-error` 即判据）", async () => {
    const { flush$, status$ } = await boot();

    // @ts-expect-error 少传一个参数
    status$.emit("s1");
    // @ts-expect-error 参数类型不对
    status$.emit("s1", "not-a-number");
    // @ts-expect-error 多传一个参数
    status$.emit("s1", 1, 2);
    // @ts-expect-error 无参事件不能带参数
    flush$.emit(1);
    // 回调**少写**参数是合法的（JS 允许忽略多余实参），这里只钉参数类型：
    status$.on((only: string, _running: number) => only);

    expect(true).toBe(true);
  });

  test("withScope(carrier)：带 tag 的监听者只收载体匹配的事件，不带 tag 的照收", async () => {
    const app = await bootstrapApplication({ providers: [Policy] });
    onTestFinished(() => app.dispose());
    const seen: string[] = [];
    const keyA = Symbol("spec.scope.a");
    const keyB = Symbol("spec.scope.b");
    // 不带 tag 的监听者：注册在宿主行的 ctx 上（就是 `EventEmitter.on` 的用法）。
    app.get(Policy).status$.on((id) => seen.push(`untagged:${id}`));
    // 带 tag 的两个监听者：注册在打了 tag 的 ctx 上（上游 `createScope` 打 tag 的同一形态）。
    subscriberOf(app.ctx.extend({ [kTag]: keyA }))("test/session-status", () =>
      seen.push("tagged-a"),
    );
    subscriberOf(app.ctx.extend({ [kTag]: keyB }))("test/session-status", () =>
      seen.push("tagged-b"),
    );

    const status$ = app.get(Policy).status$;
    // 返回事件自己（子类类型）、可链式；参数表照旧送达，监听者按载体的 filter 过滤。
    const chained: SessionStatus = status$.withScope(carrierOf(keyA));
    expect(chained, "withScope 返回事件自己").toBe(status$);
    chained.emit("s1", 1);
    expect(seen, "只有载体命中的带 tag 监听者收到，不带 tag 的照收").toEqual([
      "untagged:s1",
      "tagged-a",
    ]);

    // 去掉载体：换成没有过滤器的对象 → 一个监听者都不少（过滤确实由载体决定）。
    seen.length = 0;
    status$.withScope({}).emit("s2", 2);
    expect(seen, "载体身上没有过滤器时不过滤").toEqual(["untagged:s2", "tagged-a", "tagged-b"]);
  });

  test("withScope 在瀑布上同样过滤：带 tag 的监听者不参与合成", async () => {
    const app = await bootstrapApplication({ providers: [Policy] });
    onTestFinished(() => app.dispose());
    const keyA = Symbol("spec.scope.a");
    const keyB = Symbol("spec.scope.b");
    const seen: string[] = [];
    const flush$ = app.get(Policy).flush$;
    flush$.onWaterfall((next) => {
      seen.push("untagged");
      return next();
    });
    subscriberOf(app.ctx.extend({ [kTag]: keyA }))("test/session-flush", () =>
      seen.push("tagged-a"),
    );
    subscriberOf(app.ctx.extend({ [kTag]: keyB }))("test/session-flush", () =>
      seen.push("tagged-b"),
    );

    flush$.withScope(carrierOf(keyA)).waterfall();

    expect(seen, "瀑布只经过载体命中的那几个监听者").toEqual(["untagged", "tagged-a"]);
  });

  test("自带 cordis 过滤器的事件：onInit 后自动以自己为载体派发", async () => {
    const keyA = Symbol("spec.scope.a");
    const keyB = Symbol("spec.scope.b");

    /** 事件自己挂着过滤器（上游 `scopeTarget(agent, agent)` 落在事件上的同一形态）。 */
    @Injectable()
    class SelfScopedStatus extends EventEmitter<[string, number]> {
      constructor() {
        super("test/self-scoped-status");
      }

      [CordisContext.filter](ctx: object): boolean {
        const tag = Reflect.get(ctx, kTag);
        return tag === undefined || tag === keyA;
      }
    }

    const app = await bootstrapApplication({ providers: [SelfScopedStatus] });
    onTestFinished(() => app.dispose());
    const seen: string[] = [];
    const event = app.get(SelfScopedStatus);
    event.on((id) => seen.push(`untagged:${id}`));
    subscriberOf(app.ctx.extend({ [kTag]: keyA }))("test/self-scoped-status", () =>
      seen.push("tagged-a"),
    );
    subscriberOf(app.ctx.extend({ [kTag]: keyB }))("test/self-scoped-status", () =>
      seen.push("tagged-b"),
    );

    // 没有显式 withScope：onInit 挂好 ctx 后自己就是载体。
    event.emit("s1", 1);
    expect(seen, "自动以自己为载体：只收过滤器放行的监听者").toEqual(["untagged:s1", "tagged-a"]);
  });

  test("子类重写 withScope：onInit 的自动带上自己与显式调用都走重写后的方法", async () => {
    const keyA = Symbol("spec.scope.a");
    const keyB = Symbol("spec.scope.b");
    const rewritten: object[] = [];

    /** 重写把不管什么载体都归一成 keyB 那一份（载体怎么归一由子类决定）。 */
    @Injectable()
    class RewritingStatus extends EventEmitter<[string, number]> {
      constructor() {
        super("test/rewriting-status");
      }

      [CordisContext.filter](ctx: object): boolean {
        const tag = Reflect.get(ctx, kTag);
        return tag === undefined || tag === keyA;
      }

      override withScope(_scope: object): this {
        const normalized = carrierOf(keyB);
        rewritten.push(normalized);
        return super.withScope(normalized);
      }
    }

    const app = await bootstrapApplication({ providers: [RewritingStatus] });
    onTestFinished(() => app.dispose());
    const seen: string[] = [];
    const event = app.get(RewritingStatus);
    event.on((id) => seen.push(`untagged:${id}`));
    subscriberOf(app.ctx.extend({ [kTag]: keyA }))("test/rewriting-status", () =>
      seen.push("tagged-a"),
    );
    subscriberOf(app.ctx.extend({ [kTag]: keyB }))("test/rewriting-status", () =>
      seen.push("tagged-b"),
    );

    // 判据一：onInit 的自动调用走的是重写后的 withScope（所以载体是 keyB，不是事件自己）。
    expect(rewritten, "onInit 里调了一次 withScope").toHaveLength(1);
    event.emit("s1", 1);
    expect(seen, "按重写后的载体过滤").toEqual(["untagged:s1", "tagged-b"]);

    // 判据二：显式调用也走重写（给什么都归一成 keyB）。
    seen.length = 0;
    event.withScope({}).emit("s2", 2);
    expect(rewritten, "显式调用也进了重写的 withScope").toHaveLength(2);
    expect(seen, "还是按重写后的载体过滤").toEqual(["untagged:s2", "tagged-b"]);
  });
});
