// 错误面：状态码、业务编码、文档文案在错误类上一处定义；响应体统一成 `{ code, msg, errors[] }`。

import { isObjectLike, propertyOf } from "@morlay/zephyr-app/contract";
import type { ErrorLocation } from "./api-meta.ts";

/** 错误链里的一条描述符（也是错误体 `errors` 的元素）。 */
export interface StatusErrorDescriptor {
  readonly code: string;
  readonly message: string;
  readonly description?: string | undefined;
  readonly location?: ErrorLocation | undefined;
  /** 指向输入里的位置（JSON Pointer），不是资源路径。 */
  readonly pointer?: string | undefined;
  readonly source?: string | undefined;
  readonly errors?: readonly StatusErrorDescriptor[] | undefined;
}

/** 统一失败响应体。 */
export interface ErrorResponse {
  readonly code: number;
  readonly msg: string;
  readonly errors: readonly StatusErrorDescriptor[];
}

/** 类名 → SCREAMING_SNAKE（`SessionNotFound` → `SESSION_NOT_FOUND`）。 */
function screamingSnake(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/gu, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/gu, "$1_$2")
    .replace(/[^A-Za-z0-9]+/gu, "_")
    .toUpperCase();
}

const STATUS_TEXT: Readonly<Record<number, string>> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  409: "Conflict",
  413: "Payload Too Large",
  415: "Unsupported Media Type",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
};

/**
 * 一个状态码的短语（缺省描述用）。
 * @param status - HTTP 状态码。
 * @returns 短语。
 */
export function statusTextOf(status: number): string {
  return STATUS_TEXT[status] ?? "Error";
}

/**
 * 业务错误基类：子类给 `status`，其余（`code` / `description` / `location` / `pointer` / `source`）按需覆盖。
 * 契约面 getter（`status` / `code` / `description`）不能依赖构造参数：导出与装配期读原型，不实例化。
 */
export abstract class StatusError extends Error {
  /** HTTP 状态码。 */
  abstract get status(): number;

  /** 业务编码（缺省由类名派生）。 */
  get code(): string {
    const name = propertyOf(propertyOf(this, "constructor"), "name");
    return screamingSnake(typeof name === "string" ? name : "Error");
  }

  /** 文档里该响应的 description。 */
  get description(): string | undefined {
    return undefined;
  }

  /** 错误所在的输入位置。 */
  get location(): ErrorLocation | undefined {
    return undefined;
  }

  /** 指向输入里的 JSON Pointer。 */
  get pointer(): string | undefined {
    return undefined;
  }

  /** 引起错误的源（如 `query.limit`、`upstream`）。 */
  get source(): string | undefined {
    return undefined;
  }

  /** 自身的描述符（不含子错误）。 */
  descriptorOf(): StatusErrorDescriptor {
    const description = this.description;
    const location = this.location;
    const pointer = this.pointer;
    const source = this.source;
    return {
      code: this.code,
      message: this.message,
      ...(description === undefined ? {} : { description }),
      ...(location === undefined ? {} : { location }),
      ...(pointer === undefined ? {} : { pointer }),
      ...(source === undefined ? {} : { source }),
    };
  }

  /** 错误链：`[自身描述符, ...子描述符]`。 */
  get errors(): readonly StatusErrorDescriptor[] {
    return [this.descriptorOf(), ...this.childDescriptors()];
  }

  /** 子错误（校验失败时每个参数一条）。 */
  protected childDescriptors(): readonly StatusErrorDescriptor[] {
    return [];
  }
}

/** 一个 `StatusError` 子类的构造面（列在契约的 `errors` 里的东西）。 */
export type StatusErrorClass = new (...args: never[]) => StatusError;

/** 校验失败（400）：参数 / 请求体的问题由 carrier 在解析时收集成子描述符。 */
export class ValidationError extends StatusError {
  override get status(): number {
    return 400;
  }

  override get code(): string {
    return "VALIDATION_FAILED";
  }

  override get description(): string {
    return "输入不合法";
  }

  constructor(
    message: string,
    private readonly children: readonly StatusErrorDescriptor[] = [],
  ) {
    super(message);
  }

  protected override childDescriptors(): readonly StatusErrorDescriptor[] {
    return this.children;
  }
}

/** 框架内置的通用错误类（业务错误请自定义子类）。 */
export class BadRequest extends StatusError {
  override get status(): number {
    return 400;
  }
  override get description(): string {
    return "请求不合法";
  }
  constructor(message = "bad request") {
    super(message);
  }
}

export class Unauthorized extends StatusError {
  override get status(): number {
    return 401;
  }
  override get description(): string {
    return "未认证";
  }
  constructor(message = "unauthorized") {
    super(message);
  }
}

export class Forbidden extends StatusError {
  override get status(): number {
    return 403;
  }
  override get description(): string {
    return "无权限";
  }
  constructor(message = "forbidden") {
    super(message);
  }
}

export class NotFound extends StatusError {
  override get status(): number {
    return 404;
  }
  override get description(): string {
    return "资源不存在";
  }
  constructor(message = "not found") {
    super(message);
  }
}

export class MethodNotAllowed extends StatusError {
  override get status(): number {
    return 405;
  }
  override get description(): string {
    return "方法不允许";
  }
  constructor(message = "method not allowed") {
    super(message);
  }
}

export class Conflict extends StatusError {
  override get status(): number {
    return 409;
  }
  override get description(): string {
    return "冲突";
  }
  constructor(message = "conflict") {
    super(message);
  }
}

export class UnsupportedMediaType extends StatusError {
  override get status(): number {
    return 415;
  }
  override get description(): string {
    return "媒体类型不支持";
  }
  constructor(message = "unsupported media type") {
    super(message);
  }
}

export class Unprocessable extends StatusError {
  override get status(): number {
    return 422;
  }
  override get description(): string {
    return "无法处理的输入";
  }
  constructor(message = "unprocessable content") {
    super(message);
  }
}

export class Internal extends StatusError {
  override get status(): number {
    return 500;
  }
  override get description(): string {
    return "内部错误";
  }
  constructor(message = "internal error") {
    super(message);
  }
}

export class ServiceUnavailable extends StatusError {
  override get status(): number {
    return 503;
  }
  override get description(): string {
    return "服务不可用";
  }
  constructor(message = "service unavailable") {
    super(message);
  }
}

/** 内置通用错误类（`errors` 里也可以列它们）。 */
export const statusErrors = {
  BadRequest,
  Unauthorized,
  Forbidden,
  NotFound,
  MethodNotAllowed,
  Conflict,
  UnsupportedMediaType,
  Unprocessable,
  Internal,
  ServiceUnavailable,
};

/** 一个错误类的契约面（只读原型 getter，不实例化）。 */
export interface StatusErrorDeclaration {
  readonly status: number;
  readonly code: string;
  readonly description: string;
}

/** 沿原型链读一个键（getter 以原型本身为 receiver——原型上有 `constructor`）。 */
function prototypeValueOf(receiver: object, key: string): unknown {
  let current: object | null = receiver;
  while (current !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor !== undefined) {
      // oxlint-disable-next-line typescript/unbound-method -- 原型上的 getter 以 `receiver` 为 this 显式调用（见下一行 Reflect.apply），不是未绑定的方法引用
      const getter: (() => unknown) | undefined = descriptor.get;
      if (typeof getter === "function") return Reflect.apply(getter, receiver, []);
      if (!(key in receiver) || descriptor.value !== undefined) return descriptor.value;
    }
    const proto: unknown = Object.getPrototypeOf(current);
    current = typeof proto === "object" && proto !== null ? proto : null;
  }
  return undefined;
}

/**
 * 一个错误类的契约面（导出与装配期只读它）。
 * @param cls - 错误类。
 * @returns 状态码、业务编码与文档描述。
 * @throws 不是 `StatusError` 子类或状态码不在 4xx/5xx。
 */
export function statusErrorDeclarationOf(cls: StatusErrorClass): StatusErrorDeclaration {
  const proto = propertyOf(cls, "prototype");
  if (!isObjectLike(proto)) throw new Error("errors 里的元素必须是 StatusError 子类");
  const rawStatus = prototypeValueOf(proto, "status");
  if (
    typeof rawStatus !== "number" ||
    !Number.isInteger(rawStatus) ||
    rawStatus < 400 ||
    rawStatus > 599
  ) {
    throw new Error(
      "errors 里的 " +
        classNameOf(cls) +
        ": status 必须是 4xx/5xx 的整数（拿到 " +
        String(rawStatus) +
        "）",
    );
  }
  const rawCode = prototypeValueOf(proto, "code");
  const rawDescription = prototypeValueOf(proto, "description");
  return {
    status: rawStatus,
    code: typeof rawCode === "string" ? rawCode : screamingSnake(classNameOf(cls)),
    description: typeof rawDescription === "string" ? rawDescription : statusTextOf(rawStatus),
  };
}

function classNameOf(value: unknown): string {
  const name = propertyOf(value, "name");
  return typeof name === "string" ? name : "";
}

/**
 * 判一个值是不是 `StatusError` 子类（构造面）。
 * @param value - 任意值。
 * @returns 是不是错误类。
 */
export function isStatusErrorClass(value: unknown): value is StatusErrorClass {
  if (typeof value !== "function") return false;
  const proto: unknown = Reflect.get(value, "prototype");
  return isObjectLike(proto) && proto instanceof StatusError;
}

/**
 * 校验一份 `errors` 声明（装配期）。
 * @param errors - 错误类数组。
 * @param label - 报错前缀。
 * @throws 有元素不是 `StatusError` 子类或状态码越界。
 */
export function assertStatusErrorClasses(errors: readonly StatusErrorClass[], label: string): void {
  for (const cls of errors) {
    if (!isStatusErrorClass(cls)) {
      throw new Error(label + ": errors 里的元素必须是 StatusError 子类");
    }
    statusErrorDeclarationOf(cls);
  }
}

/**
 * 失败响应：`StatusError` 走自己的状态码与错误链；意外错误 500 + `INTERNAL_ERROR`（不给堆栈）。
 * @param error - 抛出的东西。
 * @param log - 意外错误的日志出口（缺省 `console.error`）。
 * @returns 统一错误体的响应。
 */
export function failureResponse(
  error: unknown,
  log: (error: unknown) => void = defaultLog,
): Response {
  if (error instanceof StatusError) {
    const body: ErrorResponse = { code: error.status, msg: error.message, errors: error.errors };
    return Response.json(body, { status: error.status });
  }
  log(error);
  const message = error instanceof Error ? error.message : String(error);
  const body: ErrorResponse = {
    code: 500,
    msg: message,
    errors: [{ code: "INTERNAL_ERROR", message }],
  };
  return Response.json(body, { status: 500 });
}

function defaultLog(error: unknown): void {
  console.error("[api] 处理器抛出意外错误：", error);
}
