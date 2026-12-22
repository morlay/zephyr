// 按 scope 装配：Provider 自己声明 scope（`@Injectable({ scope })`），装配器把带 scope 的行**不装
// 应用根**，而是按 scope 分组交还给宿主，由宿主在它指定的 ctx 上装（agent 域就是每个 agent 的
// `agentCtx`）。
//
// 两条判据：
// 1. **事件字段绑的是"装这一行时用的那个 ctx"**——行的事件令牌 `bus` 就是传入的 ctx，订阅随之落在
//    那个 ctx 的 scope 里（不需要谁把 ctx 显式传下去）；
// 2. **scope 决定位置**——带 scope 的行不出现在应用根，只能经 `ScopedRows.install` 装到某个 ctx 上。
// 这份 `Context` 是**类 + 模块增强**（`fiber` / `set` / `accessor` 都在它上面），
// 而裸包名 `@deepseek-ai/cordis` 导出的是类型面、不能 `new`——所以按 `src/context.ts` 引。
import { Context as CordisContext } from "@deepseek-ai/cordis/src/context.ts";
import { runInNewContext } from "node:vm";
import { setFlagsFromString } from "node:v8";
import {
  bootstrapApplication,
  Debugger,
  EventEmitter,
  inject,
  Injectable,
  mountRow,
  ScopedRows,
  type Context,
} from "@morlay/zephyr";
import { describe, expect, test } from "@morlay/zephyr/testing";
import { onTestFinished } from "vitest";
import { callableOf, isObjectLike, propertyOf } from "../compat/shape.ts";

/**
 * 拿一个强制 GC 的函数。
 *
 * `setFlagsFromString` 而不是启动参数 `node --expose-gc`：一条判据不该要求整套测试换运行参数。
 * @returns 调一次就是一次（同步的）GC。
 * @throws Node 没给出 `gc`（那就没有可用的强制 GC）。
 */
function gcOf(): () => void {
  setFlagsFromString("--expose-gc");
  const gc: unknown = runInNewContext("gc");
  if (typeof gc !== "function") throw new Error("[spec] 拿不到 gc：这个 Node 不留强制 GC 的口子");
  return () => {
    Reflect.apply(gc, undefined, []);
  };
}

/**
 * 反复强制 GC，直到判据成立。
 *
 * 每轮先让出一轮宏任务：`WeakRef` 的目标在 `deref()` 过的那个 job 内是被保活的，同一轮里再 GC 也清不掉。
 * @param gc - 强制 GC 的函数（{@link gcOf}）。
 * @param cleared - 目标已回收的判据。
 * @param rounds - 最多几轮。
 * @returns 判据最终是否成立。
 */
async function collectedWithin(
  gc: () => void,
  cleared: () => boolean,
  rounds = 20,
): Promise<boolean> {
  for (let round = 0; round < rounds; round++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    gc();
    if (cleared()) return true;
  }
  return cleared();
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
 * ctx 上的 `emit`（按名字取、判过再调）：名字只在 `SpecEvents` 这一格上取。
 * @param ctx - 装配根或 scope 的 ctx。
 * @param name - 事件名。
 * @throws 它没有 `emit`。
 */
function emitOf(ctx: object, name: keyof SpecEvents): void {
  const emit = callableOf(ctx, "emit");
  if (emit === undefined) throw new TypeError("[spec] ctx 上没有 emit");
  emit(name);
}

/** 声明方定的分类键（装配器只认 symbol，不解释它的含义）。 */
const ScopeDemo = Symbol.for("test.scope.demo");

/** 另一个 scope：用来放「清单里有、这一层没有」的提供者。 */
const ScopeOther = Symbol.for("test.scope.other");

/**
 * 本 spec 用到的**事件表**：`test/ping` 无参。
 *
 * 本仓禁止 `declare module`（`zephyr-types/no-module-augmentation`），所以事件在用例这里显式声明，
 * 不往 cordis 的 `Events` 里合并成员。
 */
type SpecEvents = { readonly "test/ping": readonly [] };

/** 无参事件：谁在自己的 scope 上派发，只有那个 scope 的订阅者收到。 */
class Ping extends EventEmitter {
  constructor() {
    super("test/ping");
  }
}

/** 带事件字段的行（事件的宿主，与业务实现同一个实例）。 */
@Injectable()
class PingRow {
  readonly ping$ = new Ping();
}

/**
 * 落在 demo scope 里的行：订阅写在 `onInit` 里，落在**装它的那个 ctx** 上。
 * @param seen - 本用例自己的探针数组（谁收到了派发）。
 * @returns 行类。
 */
function scopedPingRowOf(seen: string[]) {
  @Injectable({ scope: ScopeDemo })
  class ScopedPingRow {
    readonly ping$ = new Ping();

    onInit(): void {
      // 字段事件在 `onInit` 之前已绑好本行 ctx，这里直接订阅即可。
      this.ping$.on(() => seen.push("scoped"));
    }
  }
  return ScopedPingRow;
}

/**
 * 只记一次 `onInit`：判据是它**没有**出现在应用根上。
 * @param installed - 本用例自己的探针数组（记录 `onInit` 跑过）。
 * @returns 行类。
 */
function rootlessRowOf(installed: string[]) {
  @Injectable({ scope: ScopeDemo })
  class RootlessRow {
    onInit(): void {
      installed.push("scoped");
    }
  }
  return RootlessRow;
}

/** 普通行：用来占住应用根，证明清单里两类行可以并存。 */
@Injectable()
class RootRow {
  /** 普通行的生命周期：这条行不需要做什么，装配器照常按顺序调它。 */
  onInit(): void {}
}

/**
 * 造一个裸 ctx（模拟"某个宿主 scope"，本包不依赖任何具体宿主）。
 * @returns 根 ctx。
 */
function freshContext(): Context {
  const ctx = new CordisContext();
  onTestFinished(() => ctx.fiber.dispose());
  // 我们的 `Context` 是 cordis ctx 的子类型（只补了运行时本来就有的成员）：按形状判一次。
  return appContextOf(ctx);
}

describe("按 scope 装配", () => {
  test("mountRow 装的行：事件字段绑传入的 ctx，订阅不抛、emit 能收到", async () => {
    const ctx = freshContext();
    const row = await mountRow(ctx, PingRow);
    const seen: string[] = [];
    // 判据：这里不抛「装配完成前被使用」。
    const instance = row.instance;
    const on = callableOf(propertyOf(instance, "ping$"), "on");
    if (on === undefined) throw new Error("[spec] 行实例上没有 ping$ 的 on");
    on(() => seen.push("ping"));
    emitOf(ctx, "test/ping");
    expect(seen).toEqual(["ping"]);
  });

  test("带 scope 的行不装应用根：只能经 ScopedRows.install 装到指定 ctx", async () => {
    const installed: string[] = [];
    const app = await bootstrapApplication({
      providers: [rootlessRowOf(installed), RootRow],
    });
    onTestFinished(() => app.dispose());
    const rows = app.get(ScopedRows);
    expect(rows.scopes, "清单里声明过的 scope").toEqual([ScopeDemo]);
    expect(installed, "应用根上没有它").toEqual([]);

    const scopedCtx = freshContext();
    await rows.install(ScopeDemo, scopedCtx);
    expect(installed).toEqual(["scoped"]);
  });

  test("带 scope 的行：事件订阅落在传入的 ctx 上，根的派发收不到", async () => {
    const scopedSeen: string[] = [];
    const app = await bootstrapApplication({ providers: [scopedPingRowOf(scopedSeen)] });
    onTestFinished(() => app.dispose());
    const scopedCtx = freshContext();
    await app.get(ScopedRows).install(ScopeDemo, scopedCtx);

    emitOf(app.ctx, "test/ping");
    expect(scopedSeen, "根上的派发不进这个 scope").toEqual([]);

    // 我们的 `Context` 类型面没加载 cordis 的 `Events` 增强，`emit` 的参数是 `never`；
    // 运行期它就是同一个对象——按「有 emit 的形状」收窄一次。
    emitOf(scopedCtx, "test/ping");
    expect(scopedSeen, "本 scope 的派发收得到").toEqual(["scoped"]);
  });

  test("带 scope 的行进入诊断快照：install 之后 Debugger 看得到行与令牌", async () => {
    const installed: string[] = [];
    const app = await bootstrapApplication({ providers: [rootlessRowOf(installed), RootRow] });
    onTestFinished(() => app.dispose());
    const before = app.get(Debugger).diagnostics();
    expect(
      before.rows.map((row) => row.name),
      "装配期不装它，诊断里也就没有",
    ).not.toContain("rootless-row");
    expect(before.tokens, "装配期的令牌里也没有").not.toContain("RootlessRow");

    await app.get(ScopedRows).install(ScopeDemo, freshContext());
    const after = app.get(Debugger).diagnostics();
    expect(
      after.rows.map((row) => row.name),
      "装完之后诊断里有这一行",
    ).toContain("rootless-row");
    expect(after.rows.find((row) => row.name === "rootless-row")?.state).toBe("started");
    expect(after.tokens, "令牌也进了诊断").toContain("RootlessRow");
  });

  test("install 前缺依赖就报错：与应用根预检同一文案，同层的行都还没起", async () => {
    /** 契约：这一层里没有提供者的依赖目标。 */
    @Injectable()
    abstract class MissingDep {
      abstract readonly ok: boolean;
    }

    const started: string[] = [];

    /** 提供者在**另一个** scope 里：清单里有它（编译期覆盖过），这一层却没有。 */
    @Injectable({ scope: ScopeOther })
    class MissingDepRow extends MissingDep {
      readonly ok = true;
    }

    /** 同层的另一行：在清单里排在前面，install 若先装它就留下半层。 */
    @Injectable({ scope: ScopeDemo })
    class OkRow {
      onInit(): void {
        started.push("ok");
      }
    }

    /** 缺必需依赖的 scope 行。 */
    @Injectable({ scope: ScopeDemo })
    class NeedsMissing {
      readonly missing = inject(MissingDep);

      onInit(): void {
        started.push("needs-missing");
      }
    }

    // 装配期不装这几行（它们都不在应用根），所以装配本身照常成功。
    const app = await bootstrapApplication({ providers: [MissingDepRow, OkRow, NeedsMissing] });
    onTestFinished(() => app.dispose());
    const rows = app.get(ScopedRows);

    await expect(rows.install(ScopeDemo, freshContext())).rejects.toThrow(
      /没有提供者：.*（NeedsMissing 需要它）/u,
    );
    expect(started, "预检在装这一层的任何一行之前").toEqual([]);
  });

  test("层卸载后：诊断撤掉这一层的行，已卸载层的行实例能被回收", async () => {
    /** 本用例构造出来的行实例（弱引用：判据是装配器不再持有它）。 */
    const refs: WeakRef<object>[] = [];

    /** 带 scope 的行：构造时记下自己的弱引用。 */
    @Injectable({ scope: ScopeDemo })
    class TrackedRow {
      onInit(): void {
        refs.push(new WeakRef(this));
      }
    }

    const app = await bootstrapApplication({ providers: [TrackedRow, RootRow] });
    onTestFinished(() => app.dispose());
    const layerCtx = new CordisContext();
    await app.get(ScopedRows).install(ScopeDemo, appContextOf(layerCtx));
    const live = app.get(Debugger).diagnostics();
    expect(
      live.rows.map((row) => row.name),
      "层活着时诊断里有它的行",
    ).toContain("tracked-row");
    expect(live.tokens, "层活着时诊断里有它的令牌").toContain("TrackedRow");

    await layerCtx.fiber.dispose();

    const after = app.get(Debugger).diagnostics();
    expect(
      after.rows.map((row) => row.name),
      "层卸载后这一层的行从诊断里撤掉",
    ).not.toContain("tracked-row");
    expect(
      after.rows.map((row) => row.name),
      "应用根的行留到应用结束",
    ).toContain("root-row");
    expect(
      await collectedWithin(gcOf(), () => refs.every((ref) => ref.deref() === undefined)),
      "装配器不再持有已卸载层的行实例",
    ).toBe(true);
  });
});
