/**
 * 浏览器里的 `node:*` 替身。
 *
 * 宿主半的代码有时被**同包的相对导入**拖进 client 图（典型是 `client/connection` 的 client 半引到
 * `src/loopback-hostname.ts`、再链到 `src/http-bridge.ts`，那里 `import { Readable } from 'node:stream'`）。
 * vite 默认把 `node:*` 换成 browser-external 代理，**读取成员时抛错**，于是一整条入口求值中断——页面白屏
 * 且只有一条难以归因的报错。这里给出求值安全的空实现：这些 API 在浏览器里本不该被调用，但模块求值不应中断。
 *
 * **两份形态、同一语义**：dev 形态逐文件服务，缺失的具名导入只是 undefined（运行期），这份 ESM 够用；
 * 联邦构建走 rolldown，它把"没有该具名导出"当**构建错误**（`MISSING_EXPORT`），那里得用 CJS 形态的
 * `node-stub.cjs`——CJS 的具名导入不校验存在性。
 *
 * 这里**只有具名导出**（`import/no-default-export`）：替身补的是具名成员，客户端图里没有
 * `import x from "node:*"` 的默认导入；CJS 那份是 `module.exports` 形状，由各自的加载方式决定。
 */
// 每个替身都带一条 no-op `on()`：文件头的语义是「求值安全、调用不抛」，空类体保证不了这一点
// （真被调用时是 `undefined is not a function`），也说不清它替的是谁。
/** `node:stream` 的 `Readable` 替身。 */
export class Readable {
  /** 订阅（替身：不记监听者，也不抛）。
   * @returns 自身（node 的链式调用形状）。
   */
  on(): this {
    return this;
  }
}
/** `node:stream` 的 `Writable` 替身。 */
export class Writable {
  /** @returns 自身 */
  on(): this {
    return this;
  }
}
/** `node:stream` 的 `Duplex` 替身。 */
export class Duplex {
  /** @returns 自身 */
  on(): this {
    return this;
  }
}
/** `node:stream` 的 `Transform` 替身。 */
export class Transform {
  /** @returns 自身 */
  on(): this {
    return this;
  }
}
/** `node:stream` 的 `PassThrough` 替身。 */
export class PassThrough {
  /** @returns 自身 */
  on(): this {
    return this;
  }
}
export const pipeline = (...args: unknown[]): void => {
  const done = args.at(-1);
  if (typeof done === "function") Reflect.apply(done, undefined, []);
};
export const promises = {};
// `node:path` 的替身：`NODE_BUILTIN` 把**全部** node 内置都指到这一份，所以 client 图里只要有人写了
// `import { join } from "node:path"`（本仓的 `AppEnv` 契约就写了），缺成员就是页面白屏 +
// `does not provide an export named 'join'`。给最小合理实现而不是 `undefined`：真被调用时拼出的路径
// 形状对得上（不做规范化），比返回 `undefined` 拼出 "undefined" 好定位。

/** 路径分隔符（替身：浏览器里只有 POSIX 形态）。 */
export const sep = "/";

/**
 * 拼路径（替身：不过滤 `.` / `..`，也不规范化）。
 * @param parts - 路径片段。
 * @returns 以 `/` 连接的字符串。
 */
export function join(...parts: readonly string[]): string {
  return parts.filter((part) => part !== "").join("/");
}

/**
 * 解析成绝对路径（替身：与 {@link join} 同义）。
 * @param parts - 路径片段。
 * @returns 以 `/` 连接的字符串。
 */
export function resolve(...parts: readonly string[]): string {
  return join(...parts);
}

/**
 * 规范化（替身：原样返回，不做 `.` / `..` 折叠）。
 * @param value - 路径。
 * @returns 同一条路径。
 */
export function normalize(value: string): string {
  return value;
}

/**
 * 目录部分（替身：只认最后一个 `/`）。
 * @param value - 路径。
 * @returns 目录部分，没有则 `.`。
 */
export function dirname(value: string): string {
  const index = value.lastIndexOf("/");
  return index <= 0 ? "." : value.slice(0, index);
}

/**
 * 最后一段（替身：只认 `/`）。
 * @param value - 路径。
 * @returns 最后一段。
 */
export function basename(value: string): string {
  const index = value.lastIndexOf("/");
  return index === -1 ? value : value.slice(index + 1);
}

/**
 * 扩展名（替身：只认最后一段的第一个 `.`）。
 * @param value - 路径。
 * @returns 扩展名（含点），没有则空串。
 */
export function extname(value: string): string {
  const base = basename(value);
  const index = base.lastIndexOf(".");
  return index <= 0 ? "" : base.slice(index);
}

/**
 * 相对路径（替身：直接给目标）。
 * @param _from - 起点（替身不用）。
 * @param to - 目标。
 * @returns 目标路径。
 */
export function relative(_from: string, to: string): string {
  return to;
}

/**
 * 是不是绝对路径（替身：只看首字符）。
 * @param value - 路径。
 * @returns 是否以 `/` 开头。
 */
export function isAbsolute(value: string): boolean {
  return value.startsWith("/");
}
