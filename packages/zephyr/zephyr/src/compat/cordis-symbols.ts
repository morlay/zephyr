// cordis 内部符号表的读口：框架要用的那几个符号从这里取——别处不 import 上游、不直写符号名。
//
// 符号表在 cordis 的 `src/utils.ts`（包根没有转出来；包 `exports` 有 `./src/*`，所以按那个入口引）。
import { symbols } from "@deepseek-ai/cordis/src/utils.ts";

/**
 * cordis 的监听者过滤器符号（`Context.filter`）：派发时 cordis 在 thisArg 上问它
 * （`thisArg?.[Context.filter](hook.ctx)` 判这个监听者收不收）——派发载体就是靠它过滤监听者的。
 */
export const cordisFilterKey: symbol = symbols.filter;

/**
 * cordis 的追踪标记符号（`Service.tracker`）：实例上带着它就是「按读它的 ctx 绑定」的服务
 * （属性读会换个面、`this.ctx` 是访问者的 ctx）。判据只认这个标记，不认识任何域。
 */
export const cordisTrackerKey: symbol = symbols.tracker;
