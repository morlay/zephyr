// 跨度面：嵌套、耗时、错误状态都在这里（日志只记事件，不再有 `act` 与 `duration_ms`）。
//
// 公开面是我们自己的 `Tracer` / `Span`（只露业务用得上的几个成员）；
// `@opentelemetry/sdk-trace-node` 只活在这个文件里。
//
// **唯一的进程级全局**：OTel 的 context manager（跨 `await` 传播 active span），只在这里设一次。
import { context, SpanStatusCode, trace, type Span as SdkSpan } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  NodeTracerProvider,
  type ReadableSpan,
  type SpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { Injectable } from "@morlay/zephyr";
import type { LogResource } from "./exporter.ts";
import { resourceOf, type ResourceConfig } from "./resource.ts";

/** 服务名（`ctx.trace` 与 `inject(Tracer)` 是同一个实例）。 */
export const TRACER_SERVICE = "trace";

/** 业务能用的 span 面（只露这几个成员：OTel 的 `Span` 大得多）。 */
export interface Span {
  /** 是否在记录（采样关闭 / 没有处理器时为 false）。 */
  readonly recording: boolean;

  /**
   * 挂一个属性。
   * @param key - 属性名（semconv）。
   * @param value - 标量值。
   */
  setAttribute(key: string, value: string | number | boolean): void;

  /**
   * 标记这一步失败（状态 + 异常事件）。
   * @param error - 失败对象。
   */
  setError(error: unknown): void;
}

/**
 * 手动生命周期的跨度（跨事件的操作，如一次 HTTP 请求）：「开始 → 结束」由调用方掌握。
 *
 * 与 {@link Tracer.withSpan} 的区别：那个用回调包住一段同步/异步代码，这个跨事件边界。
 */
export interface TaskSpan {
  /** 是否在记录。 */
  readonly recording: boolean;

  /**
   * 挂一个属性。
   * @param key - 属性名（semconv）。
   * @param value - 标量值。
   */
  setAttribute(key: string, value: string | number | boolean): void;

  /**
   * 标记失败。
   * @param error - 失败对象。
   */
  setError(error: unknown): void;

  /**
   * 到现在为止的毫秒数（不结束 span）。
   * @returns 毫秒。
   */
  elapsed(): number;

  /**
   * 结束 span，返回总耗时。
   *
   * `run` 在 span 的上下文里执行（日志因此带上 traceId/spanId），并在它之前拿到耗时——
   * 于是「耗时由 span 算、日志由同一段写」是一件事。
   * @param run - 结束前要做的事（可选）。
   * @returns 总耗时（毫秒）。
   */
  end(run?: (elapsedMs: number) => void): number;
}

/**
 * 值的形状判据：一个真的跨度面。
 * @param value - `inject.optional(Tracer)` 拿到的值。
 * @returns 是不是可用的跨度面。
 */
export function isTracer(value: unknown): value is Tracer {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "withSpan") === "function"
  );
}

/** 跨度面：`withSpan` 是唯一入口。 */
@Injectable({ name: TRACER_SERVICE })
export abstract class Tracer {
  /**
   * 包住一段异步操作：开始 span → 在 active context 里跑 → settle 后结束（嵌套自动成父子）。
   *
   * 失败时标记 ERROR 并原样抛出。
   * @param name - span 名（如 `rpc.call`）。
   * @param run - 这段操作。
   * @returns `run` 的结果。
   */
  abstract withSpan<T>(name: string, run: (span: Span) => Promise<T>): Promise<T>;

  /**
   * 包住一段同步操作（同样的语义，`run` 返回即刻结束）。
   * @param name - span 名。
   * @param run - 这段操作。
   * @returns `run` 的返回值。
   */
  abstract withSpan<T>(name: string, run: (span: Span) => T): T;

  /**
   * 开一个**手动**跨度的 span（跨事件边界：开始与结束由调用方掌握，不进 active context）。
   * @param name - span 名（如 `http request`）。
   * @returns 手动跨度。
   */
  abstract startSpan(name: string): TaskSpan;
}

/**
 * 值是不是 Promise（异步 `run` 要等 settle 再 `end()`）。
 * @param value - 候选值。
 * @returns 是不是 thenable。
 */
function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof Reflect.get(value, "then") === "function"
  );
}

/**
 * 把 sdk 的 span 收成我们的最小面。
 * @param sdkSpan - sdk 的 span。
 * @returns 我们的 span。
 */
function spanOf(sdkSpan: SdkSpan): Span {
  return {
    get recording() {
      return sdkSpan.isRecording();
    },
    setAttribute(key, value) {
      sdkSpan.setAttribute(key, value);
    },
    setError(error) {
      const message = error instanceof Error ? error.message : String(error);
      sdkSpan.setStatus({ code: SpanStatusCode.ERROR, message });
      sdkSpan.recordException(error instanceof Error ? error : new Error(message));
    },
  };
}

/**
 * 把 sdk 的 span 收成手动跨度（起点用单调时钟算，`end()` 返回 span 的耗时）。
 * @param sdkSpan - sdk 的 span。
 * @returns 手动跨度。
 */
function taskSpanOf(sdkSpan: SdkSpan): TaskSpan {
  const startedAt = performance.now();
  let closed = false;
  const close = (elapsed: number): number => {
    if (!closed) {
      closed = true;
      sdkSpan.end();
    }
    return elapsed;
  };
  return {
    get recording() {
      return sdkSpan.isRecording();
    },
    setAttribute(key, value) {
      sdkSpan.setAttribute(key, value);
    },
    setError(error) {
      const message = error instanceof Error ? error.message : String(error);
      sdkSpan.setStatus({ code: SpanStatusCode.ERROR, message });
      sdkSpan.recordException(error instanceof Error ? error : new Error(message));
    },
    elapsed() {
      return Math.round(performance.now() - startedAt);
    },
    end(run) {
      const elapsed = Math.round(performance.now() - startedAt);
      try {
        if (run !== undefined) {
          // 在 span 的上下文里跑：日志因此带上这个 span 的 traceId/spanId。
          context.with(trace.setSpan(context.active(), sdkSpan), () => {
            run(elapsed);
          });
        }
      } catch (error) {
        close(elapsed);
        throw error;
      }
      return close(elapsed);
    },
  };
}

/**
 * 我们自己的 span processor：**它现在是 span 链路的终点**（exporter 还没接）。
 *
 * 必须显式注册：provider 默认挂的是 `NoopSpanProcessor`，那样 `onStart` / `onEnd` 根本不会被调用，
 * span 只是「有一个 context」而没有处理生命周期。接 collector 时把 `onEnd` 交给 exporter 即可，
 * 调用点与 provider 都不用改。
 */
class DropSpanProcessor implements SpanProcessor {
  /** 目前不做任何事（span 从这里丢弃）。 */
  onStart(): void {}

  /**
   * 一条 span 结束。
   * @param _span - 结束的 span（暂时丢弃）。
   */
  onEnd(_span: ReadableSpan): void {}

  /** 没有缓冲：无需冲刷。 */
  forceFlush(): Promise<void> {
    return Promise.resolve();
  }

  /** 没有资源要放：无需收尾。 */
  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}

/** 跨度面的默认实现：持 `NodeTracerProvider`，随 fiber 销毁。 */
export class TracerDefault extends Tracer {
  private readonly provider: NodeTracerProvider;

  /** sdk 的 tracer（只在本文件用）。 */
  private readonly tracer: ReturnType<NodeTracerProvider["getTracer"]>;

  /**
   * @param config - 装配面的覆盖（resource / 服务名）。
   */
  constructor(config: ResourceConfig = {}) {
    super();
    const resource: LogResource = resourceOf(config);
    this.provider = new NodeTracerProvider({
      resource: resourceFromAttributes(resource),
      // processor 是必需的（默认的 Noop 不会跑 onStart/onEnd）：它是将来 exporter 的位置。
      spanProcessors: [new DropSpanProcessor()],
    });
    // 唯一的进程级全局：没有它，`await` 之后 `context.active()` 就找不到当前 span（日志也就不带 traceId）。
    context.setGlobalContextManager(new AsyncLocalStorageContextManager());
    this.tracer = this.provider.getTracer("zephyr");
  }

  /** @param name - span 名。 @param run - 这段操作。 @returns `run` 的返回值。 */
  withSpan<T>(name: string, run: (span: Span) => Promise<T>): Promise<T>;

  /** @param name - span 名。 @param run - 这段操作。 @returns `run` 的返回值。 */
  withSpan<T>(name: string, run: (span: Span) => T): T;

  /** @param name - span 名。 @param run - 这段操作。 @returns `run` 的返回值。 */
  withSpan(name: string, run: (span: Span) => unknown): unknown {
    return this.tracer.startActiveSpan(name, (sdkSpan) => {
      const span = spanOf(sdkSpan);
      try {
        const result = run(span);
        if (!isPromiseLike(result)) {
          sdkSpan.end();
          return result;
        }
        return result.then(
          (value) => {
            sdkSpan.end();
            return value;
          },
          (error: unknown) => {
            span.setError(error);
            sdkSpan.end();
            throw error;
          },
        );
      } catch (error) {
        span.setError(error);
        sdkSpan.end();
        throw error;
      }
    });
  }

  /** @param name - span 名。 @returns 手动跨度。 */
  startSpan(name: string): TaskSpan {
    return taskSpanOf(this.tracer.startSpan(name));
  }

  /** 随 fiber 销毁：把 provider 关掉。 */
  protected onDispose(): void {
    void this.provider.shutdown();
  }
}
