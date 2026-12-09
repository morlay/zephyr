// 装配收尾的日志出口：把行作用域里的 `ctx.logger` 接到结构化出口（`LogSink`）。
//
// 为什么需要它：cordis 的 `ctx.logger` 默认没有 exporter（消息只进内存），所以 `[routes]` / `[rpc]`
// 这类装配观测点在真实启动时看不见——只有单测里通过 `ctx.logger.exporter()` 捕获得到。
//
// **上游的 printf 面一行都不用改，兼容只做在这一层**：
//   ① 格式化交回上游 `Logger.format` —— `%s/%d/%i/%f/%o/%O/%c/%C`、`%%`、Error 首参展开栈、
//      按行截断到 `maxLength` 都是上游语义；不用 `node:util` 自己再展开一遍（那会与上游漂移：
//      util 的 `%o` 是 inspect、`%c` 原样输出，和 cordis 的 JSON 化与颜色约定不是一回事）；
//   ② 级别门槛用上游 exporter 的 `levels`（默认 INFO，见 `logLevelsOf`）——上游 `_method` 按
//      `exporter.levels[name] ?? levels.default ?? logger.level ?? INFO` 过滤，声明了这一格才算接管；
//   ③ 消息的作用域（`log.logger`）交给出口拼（`LogRecord.scope`），记录本体不带 OTel 类型。
import { Logger as CordisLogger, type Exporter, type Message } from "@deepseek-ai/cordis/src/logger.ts";
// cordis 的 `ctx.logger` 与出口不同物：前者是行作用域的 printf 面，后者是记录面。
import { inject, Injectable, Logger as RowLogger } from "@morlay/zephyr";
import { isLogger, Logger, type LogRecord } from "@morlay/zephyr-log";

/**
 * format 用的出口：只承载上游 `Logger.format` 会读的默认值（`formatters` / `maxLength`），不落任何输出。
 *
 * 单独一份而不是复用注册的那个：`Logger.format` 只读 `formatters` / `maxLength` / `colors` 三格，
 * 混用会让「格式化」与「写到哪」隐式耦合。
 */
const FORMAT_ONLY: Exporter = { export: () => {} };

/** 上游 `LoggerLevel`（`const enum`，运行期没有值）：ERROR=0 / WARN=1 / INFO=2 / DEBUG=3。 */
const LEVEL_INFO = 2;
const LEVEL_DEBUG = 3;

/**
 * 这个 exporter 的级别门槛（上游 `levels.default` 语义：`targetLevel < level` 的消息不会进来）。
 *
 * 默认 INFO —— 上游 `ctx.logger` 的默认级别就是 INFO，声明 DEBUG 会让每一条调试消息都走一遍序列化；
 * `ZEPHYR_LOG_LEVEL=debug` 放开到 DEBUG（框架自己的诊断开关，`ZEPHYR_` 前缀）。
 * @param env - 读哪份环境（缺省 `process.env`；判据给假表）。
 * @returns exporter 的 `levels`。
 */
export function logLevelsOf(
  env: Readonly<Record<string, string | undefined>> = process.env,
): { readonly default: number } {
  return { default: env["ZEPHYR_LOG_LEVEL"] === "debug" ? LEVEL_DEBUG : LEVEL_INFO };
}

/**
 * 取 logger 上的 `exporter`（cordis `LoggerService` 的成员，契约 `Logger` 只声明 severity 方法）。
 *
 * 按成员在不在判：没有 exporter 的 logger（替身、精简装配）直接给 `undefined`，调用方跳过即可。
 * @param logger - `inject(Logger)` 拿到的实例。
 * @returns 已绑定 `this` 的注册函数（返回值是摘除用的 disposer），或 `undefined`。
 */
function exporterOf(
  logger: object,
): ((exporter: Exporter) => (() => void) | void) | undefined {
  // `Reflect.apply` 把「调用」做成真类型：`this` 仍是那个 logger（上游按 `this` 读内部状态）。
  const value: unknown = Reflect.get(logger, "exporter");
  if (typeof value !== "function") return undefined;
  return (exporter: Exporter): (() => void) | void => {
    const removed: unknown = Reflect.apply(value, logger, [exporter]);
    if (typeof removed !== "function") return undefined;
    // 上游给的是闭包（不读 `this`）：包一层只为把 unknown 收成可调用面，不改变语义。
    return () => {
      Reflect.apply(removed, undefined, []);
    };
  };
}

/**
 * 这一级要不要附调用栈：警告与错误默认附；`ZEPHYR_LOG_STACKS=0` 关掉。
 *
 * 附栈的理由：被吞掉的失败（监听器抛错、被 catch 成一行文案的异常）只剩一句 message，
 * 没有栈就看不出「谁在什么路径上触发的」——补在这里是唯一不用改上游代码的地方。
 * 与上游 `Logger.format` 给 Error 首参展开的栈不同：那一条说的是「这个错误在哪抛的」，
 * 这一条说的是「这条日志在哪写的」，两者都要。
 */
const STACKS_BY_DEFAULT = process.env["ZEPHYR_LOG_STACKS"] !== "0";

/**
 * 调用方栈（跳过本文件里固定的几帧）。
 * @param skip - 从 `new Error()` 的栈里跳过的帧数（含第一行 `Error`）。
 * @returns 每帧一行的缩进文本；拿不到栈时为空串。
 */
export function callerStackOf(skip: number): string {
  const stack = new Error().stack;
  if (stack === undefined) return "";
  return stack
    .split("\n")
    .slice(skip)
    .filter((line) => line.trim() !== "")
    .map((line) => `  ${line.trim()}`)
    .join("\n");
}

/** 一条 cordis 日志消息（`LoggerService.exporter` 收到的那个形状）。 */
export type CordisLogMessage = Pick<Message, "args" | "type" | "level" | "name">;

/**
 * 一条 cordis 日志消息的正文：上游格式化后的文本（**不含**调用点栈）。
 * @param message - cordis 的 message（`args` 是 printf 参数）。
 * @returns 一行文本（不含结尾换行）。
 */
export function logTextOf(message: CordisLogMessage): string {
  // 上游的 `Logger.format` 只读这几格，其余（`sn` / `ts` / `fiber`）在格式里用不到。
  return CordisLogger.format(FORMAT_ONLY, {
    sn: 0,
    ts: 0,
    args: [...message.args],
    type: message.type,
    level: message.level,
    name: message.name,
  });
}

/**
 * 调用点栈（警告与错误默认附；`ZEPHYR_LOG_STACKS=0` 关掉）。
 *
 * 它进的是**属性**（`code.stacktrace`），不是正文：正文里塞多行栈会让一行日志看起来像崩溃，
 * 也会把结构化字段埋掉（见设计记录的「栈是属性不是正文」）。
 * @param message - cordis 的 message。
 * @param stacks - 是否允许附栈（默认取环境开关）。
 * @returns 栈文本，或 `undefined`。
 */
export function logStackOf(
  message: CordisLogMessage,
  stacks: boolean = STACKS_BY_DEFAULT,
): string | undefined {
  const withStack = message.type === "warn" || message.type === "error";
  if (!withStack || !stacks) return undefined;
  return callerStackOf(3);
}

/**
 * cordis 的一条 message → 一条记录（级别、正文、logger 作用域）。
 *
 * 抽成纯函数是为了让判据只咬「映射对不对」（不必起一个带 exporter 的 cordis logger）：
 * 调用点（`this.logger.error("…", …)` 那几十处）因此一行都不用改，产出就是同一套模型。
 * @param message - cordis 的 message。
 * @returns 记录（时间与 resource 由 `LogProvider` 补）。
 */
export function logEntryOf(message: CordisLogMessage): LogRecord {
  const stack = logStackOf(message);
  return {
    // 级别以上游的 `type` 为准：`level` 会被 logger 的 intercept 影响，`type` 才是调用的是哪个方法。
    severity: message.type,
    body: logTextOf(message),
    ...(message.name === "" ? {} : { scope: message.name }),
    // 栈是属性（自定义键）：正文保持一句话，json 里也是独立字段，不污染 body。
    ...(stack === undefined ? {} : { attributes: { "code.stacktrace": stack } }),
  };
}

@Injectable()
export class LoggerExporterDefault {
  /** cordis 的行作用域日志（被接管的那一面）。 */
  private readonly cordis = inject(RowLogger);

  /** 结构化日志面（装配给了就用装配那份；构造期拿到的是占位符，见 `isLogger`）。 */
  private readonly provided = inject.optional(Logger);

  /** 注销这一份 exporter（行卸载时用）。 */
  private remove: (() => void) | undefined;

  protected onInit(): void {
    const register = exporterOf(this.cordis);
    if (register === undefined) return;
    // 装配观测点（路由表、RPC 拦截）属于运行期契约，不是调试探针：所有级别都进同一条出口
    // （出口决定 text / json），不按 fd 分流——结构化日志要的是**一条流**（收集端按 severity 分档）。
    const logger = isLogger(this.provided) ? this.provided : undefined;
    if (logger === undefined) return;
    const removed = register({
      levels: logLevelsOf(),
      export: (message) => {
        const entry = logEntryOf(message);
        // 作用域用派生 logger 表达（不再有 `write(record)`）：`withName` 落 semconv 的 `log.logger`。
        const target = entry.scope === undefined ? logger : logger.withName(entry.scope);
        const attributes = entry.attributes;
        if (entry.severity === "error") target.error(entry.body, attributes);
        else if (entry.severity === "warn") target.warn(entry.body, attributes);
        else if (entry.severity === "debug") target.debug(entry.body, attributes);
        else target.info(entry.body, attributes);
      },
    });
    if (typeof removed === "function") this.remove = removed;
  }

  protected onDispose(): void {
    // 行会被卸载后重挂（per-agent 装配、HMR）：不摘掉的话，同一个进程里会留下第二份 exporter，
    // 一行日志写两遍（而且第二份永远不释放）。
    this.remove?.();
    this.remove = undefined;
  }
}
