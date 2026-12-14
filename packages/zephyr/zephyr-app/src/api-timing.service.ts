// **通道级的首字节 / 首帧计时**：一处覆盖全部 API 面（rpc 拦截、交付物路由、404、mux 升级）。
//
// 为什么在通道级而不是每个 handler 里：`/api` 上的每条路都经这张表，一处计一次就够；分散到 handler
// 里必然会漏掉「没有 handler」的那些路径（404、未注册的 upgrade），而它们恰恰是最常被问「慢在哪」的。
//
// 两个口径（都走 `Logger` 那一层，见 `@morlay/zephyr-log` 的设计 `20261205-日志统一到OTel日志语义.md`）：
//   HTTP：一次请求**恰好一行**记录，`body: "http request"`，属性
//         `http.request.method` / `url.path` / `http.response.status_code` / `duration_ms` /
//         `first_byte_ms` / `http.response.body.size`；
//   upgrade：一条 socket 的**首帧**一行记录，`body: "mux first frame"`，属性 `url.path` / `duration_ms`。
//
// 首字节在**首次写出**（`writeHead` / `write` / `end`）时记，只在记第一次；`total` 在请求收尾
// （`finish` / `close`）打，所以一行里两个数都全——一行也是刻意的：一行日志 = 一次请求。
// 总耗时取自这次请求的 span（`Tracer.startSpan(...).end()`），日志在同一个 span 上下文里发；
// 没装跨度面时退回本地时钟。
// `first_byte_ms` 与 `duration_ms` 都是**自定义**属性（OTel 的时长属于 span，不在 logs semconv 内）。
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { inject, Injectable } from "@morlay/zephyr";
import {
  isLogger,
  isTracer,
  Logger,
  Tracer,
  type LogSeverity,
  type TaskSpan,
} from "@morlay/zephyr-log";
import { isObjectLike } from "@morlay/zephyr-app/contract";

/** 响应体的一块（handler 直接写 res 时能给的那几种）。 */
type ResponseChunk = string | Buffer | Uint8Array;

/**
 * `ServerResponse` 上被计时接管的那三个方法，按本模块要的宽松签名看一次。
 *
 * 放宽而不是收窄：它们是重载方法，接不住 `unknown[]`；这里只做「记一个时间点、原样转发」。
 */
interface TimedResponse {
  writeHead(...args: unknown[]): ServerResponse;

  write(chunk: ResponseChunk, ...rest: unknown[]): boolean;

  end(...args: unknown[]): ServerResponse;
}

/** 一个 socket 的写出面（`Duplex.write` 的宽松签名，同上）。 */
interface TimedSocket {
  write(chunk: unknown, ...rest: unknown[]): boolean;
}

/**
 * 请求路径（去掉查询串）。
 * @param req - 原始请求。
 * @returns 以 `/` 开头的路径。
 */
function pathOf(req: IncomingMessage): string {
  return (req.url ?? "/").split("?")[0] ?? "/";
}

/**
 * 一段的毫秒数（取整：日志里读到的是「大概多久」，不是微基准）。
 * @param startedAt - 起点（`performance.now()`）。
 * @param at - 终点。
 * @returns 毫秒数。
 */
function elapsedOf(startedAt: number, at: number): number {
  return Math.round(at - startedAt);
}

/**
 * 一块响应体的字节数（`write` 的入参能是字符串或二进制块）。
 * @param chunk - 写出去的那一块。
 * @returns 字节数。
 */
function sizeOf(chunk: unknown): number {
  if (typeof chunk === "string") return Buffer.byteLength(chunk);
  if (chunk instanceof Uint8Array) return chunk.byteLength;
  return 0;
}

/**
 * 状态码 → 级别：5xx 是 error、4xx 是 warn、其余 info。
 * @param status - HTTP 状态码。
 * @returns 级别。
 */
function severityOf(status: number): LogSeverity {
  if (status >= 500) return "error";
  if (status >= 400) return "warn";
  return "info";
}

/**
 * 值的形状判据：一个真的计时面。
 *
 * 同 `isLogger` 的理由：`inject.optional(ApiTiming)` 在构造期给的是占位符，真实例要等装配阶段换上。
 * @param value - `inject.optional(ApiTiming)` 拿到的值。
 * @returns 是不是可用的计时面。
 */
export function isApiTiming(value: unknown): value is ApiTiming {
  return isObjectLike(value) && typeof Reflect.get(value, "track") === "function";
}

/** 通道级的首字节 / 首帧计时（默认开启：它只写一行日志，不改任何响应行为）。 */
@Injectable()
export class ApiTiming {
  /** 结构化日志面（装配给了就用装配那份；构造期拿到的是占位符，见 `isLogger`）。 */
  private readonly provided = inject.optional(Logger);

  /** 跨度面（装配给了就用装配那份；构造期拿到的是占位符，见 `isTracer`）。 */
  private readonly providedTracer = inject.optional(Tracer);

  /**
   * 这条计时用的日志面；装配没装日志那一行时是 `undefined`（那就只计时、不写日志）。
   *
   * **不自己造一份**：`Logger` 依赖接收侧（那是装配的事），伪造一份只会写出半截记录。
   */
  private get logger(): Logger | undefined {
    return isLogger(this.provided) ? this.provided : undefined;
  }

  /**
   * 这次请求用的跨度；装配没装 `trace` 那一行时是 `undefined`（耗时就退回本地时钟）。
   *
   * **不自己造一份**：`Tracer` 依赖 provider（那是装配的事）。
   */
  private get tracer(): Tracer | undefined {
    return isTracer(this.providedTracer) ? this.providedTracer : undefined;
  }

  /**
   * 给一次 HTTP 请求计时：首字节在首次写出时记，一行日志在请求收尾时打。
   *
   * **可重入安全**：多次 `write` 只记一次首字节；`finish` 与 `close` 都可能来，只打一行。
   * 不改响应行为（不延迟写出、不改 header）：接管只是「记时间点 + 原样转发」。
   * @param req - 原始请求（方法 / 路径）。
   * @param res - 这次请求的响应。
   */
  track(req: IncomingMessage, res: ServerResponse): void {
    const startedAt = performance.now();
    const path = pathOf(req);
    const method = req.method ?? "GET";
    // **先取原件再接管**：`res.writeHead` 等会儿就被换掉，晚一步读到的是自己（无限递归）。
    const raw: TimedResponse = res;
    const writeHead = raw.writeHead.bind(raw);
    const write = raw.write.bind(raw);
    const end = raw.end.bind(raw);
    let firstByteAt: number | undefined;
    let bodyBytes = 0;
    const markFirstByte = (): void => {
      // `??=`：多次写出只认第一次（首字节的定义就是第一次）。
      firstByteAt ??= performance.now();
    };
    res.writeHead = (...args: unknown[]): ServerResponse => {
      markFirstByte();
      return writeHead(...args);
    };
    res.write = (chunk: ResponseChunk, ...rest: unknown[]): boolean => {
      markFirstByte();
      bodyBytes += sizeOf(chunk);
      return write(chunk, ...rest);
    };
    res.end = (...args: unknown[]): ServerResponse => {
      // `end()` 会隐式发头：没有显式 `writeHead` 的响应，它的首字节就落在这里。
      markFirstByte();
      bodyBytes += sizeOf(args[0]);
      return end(...args);
    };
    // 一次请求一个手动 span：耗时由它算，日志在它的上下文里发（因此带 traceId/spanId）。
    const span: TaskSpan | undefined = this.tracer?.startSpan("http request");
    let logged = false;
    const flush = (): void => {
      if (logged) return;
      logged = true;
      /** @param durationMs - 这次请求的耗时（来自 span；没有跨度时用本地时钟）。 */
      const emit = (durationMs: number): void => {
        const logger = this.logger;
        if (logger === undefined) return;
        const first = firstByteAt === undefined ? performance.now() : firstByteAt;
        const attributes = {
          "http.request.method": method,
          "url.path": path,
          "http.response.status_code": res.statusCode,
          // 自定义属性（见文件头）：总耗时（span 算的）与首字节各一格。
          duration_ms: durationMs,
          first_byte_ms: elapsedOf(startedAt, first),
          "http.response.body.size": bodyBytes,
        };
        // 状态码决定级别：5xx 是 error、4xx 是 warn、其余 info（事件名落 OTLP 的 `eventName`）。
        const severity = severityOf(res.statusCode);
        if (severity === "error") logger.error("http request", attributes);
        else if (severity === "warn") logger.warn("http request", attributes);
        else logger.event("http request", attributes);
      };
      if (span === undefined) emit(elapsedOf(startedAt, performance.now()));
      else span.end(emit);
    };
    // `finish` 正常收尾、`close` 连接断（客户端取消 / socket 出错）：两条都接，只打第一行。
    res.once("finish", flush);
    res.once("close", flush);
  }

  /**
   * 给一条 upgrade 交接出来的 socket 计时：第一条写出即首帧。
   *
   * 与 {@link track} 分开：这条 socket 上跑的是一条长连接（mux），没有 `finish` 可等，
   * 关心的也只是「宿主第一帧多久到」。
   * @param socket - 交接给上游 mux 的 socket。
   * @param path - 这次 upgrade 的路径（日志里点出来是哪条）。
   * @returns 到现在为止的毫秒数（收尾时读一次即可）。
   */
  trackSocket(socket: Duplex, path: string): () => number {
    const startedAt = performance.now();
    // 同上：先取原件再接管。
    const raw: TimedSocket = socket;
    const write = raw.write.bind(raw);
    let logged = false;
    raw.write = (chunk: unknown, ...rest: unknown[]): boolean => {
      if (!logged) {
        logged = true;
        this.logger?.event("mux first frame", {
          "url.path": path,
          // 同上：自定义的「首帧多久到」。
          duration_ms: elapsedOf(startedAt, performance.now()),
        });
      }
      return write(chunk, ...rest);
    };
    return () => performance.now() - startedAt;
  }
}
