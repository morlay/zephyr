// 路由声明：`@ApiGroup(group, version, options)` + `@ApiRoute(options)`。
//
// 编译期守卫（input 键集合 ⇔ 签名对象键、逐键类型 ⇔ schema 输出、output 形态 ⇔ 返回类型）挂在
// `@ApiRoute` 的装饰器签名上；装配期校验（路径变量、参数重名、operationId 唯一、重复路由）在
// `@ApiGroup` 与 `ApiRouter.attach` 里。

import type { z } from "zod";
import type {
  ApiBodyMeta,
  ApiCallbackMeta,
  ApiExternalDocs,
  ApiGroupMeta,
  ApiInfo,
  ApiParamMeta,
  ApiRouteMeta,
  ApiSecurity,
  ApiServer,
  ApiTag,
  ApiWebhookMeta,
  HttpMethod,
  ParamLocation,
} from "./api-meta.ts";
import { apiGroupRefOf, type ApiGroupRef } from "./api-group.ts";
import { bodyMetaOf, Content, outputMetaOf, type BodyDecl, type OutputDecl } from "./content.ts";
import { apiMiddlewareOf, type ApiMiddleware } from "./middleware.ts";
import { paramMetaOf, type ParamDecl } from "./param.ts";
import type { ApiResult } from "./result.ts";
import { assertStatusErrorClasses, type StatusErrorClass } from "./status-error.ts";
import type { OutboundCallOptions } from "./outbound.ts";

/** 一份 `input` 声明：键是参数或 `body`。 */
export type InputDecls = Readonly<Record<string, ParamDecl | BodyDecl>>;

type DeclaredParamValue<D> =
  D extends ParamDecl<ParamLocation, infer S extends z.ZodType, infer R extends boolean>
    ? R extends true
      ? z.output<S>
      : z.output<S> | undefined
    : never;

type DeclaredBodyValue<D> =
  D extends BodyDecl<infer _K, infer S> ? (S extends z.ZodType ? z.output<S> : unknown) : never;

type DeclaredValue<D> = D extends ParamDecl ? DeclaredParamValue<D> : DeclaredBodyValue<D>;

type DeclaredValues<Decl extends InputDecls> = {
  [K in keyof Decl]: DeclaredValue<Decl[K]>;
};

type ExactKeys<Params, Decl> = [Exclude<keyof Params, keyof Decl>] extends [never]
  ? [Exclude<keyof Decl, keyof Params>] extends [never]
    ? unknown
    : { readonly __missing_in_params__: Exclude<keyof Decl, keyof Params> }
  : { readonly __not_declared__: Exclude<keyof Params, keyof Decl> };

type SameValues<Params, Decl extends InputDecls> = {
  [K in keyof Decl & keyof Params]: [Params[K]] extends [DeclaredValues<Decl>[K]]
    ? [DeclaredValues<Decl>[K]] extends [Params[K]]
      ? true
      : false
    : false;
}[keyof Decl & keyof Params] extends true
  ? unknown
  : { readonly __value_mismatch__: keyof Params & keyof Decl };

type OutputContentOf<Out> = Out extends { readonly content: infer C } ? C : Out;

type DeclaredReturn<Out> =
  OutputContentOf<Out> extends BodyDecl<infer K, infer S>
    ? K extends "sse"
      ? S extends z.ZodType
        ? Promise<ApiResult<AsyncIterable<z.output<S>>>>
        : never
      : S extends z.ZodType
        ? Promise<ApiResult<z.output<S>>>
        : Promise<ApiResult<void>>
    : never;

type OutputGuard<Out, Ret> = [Ret] extends [DeclaredReturn<Out>]
  ? [DeclaredReturn<Out>] extends [Ret]
    ? unknown
    : {
        readonly __output_does_not_match_declared_body__: {
          expected: DeclaredReturn<Out>;
          returned: Ret;
        };
      }
  : {
      readonly __output_does_not_match_declared_body__: {
        expected: DeclaredReturn<Out>;
        returned: Ret;
      };
    };

type RouteGuard<Params, Decl extends InputDecls, Out, Ret> = ExactKeys<Params, Decl> &
  SameValues<Params, Decl> &
  OutputGuard<Out, Ret>;

/** 一个 callback 的声明。 */
export interface ApiCallbackOptions<B extends BodyDecl | undefined = BodyDecl | undefined> {
  /** 目标 URL：OpenAPI runtime expression（如 `{$request.body#/callbackUrl}`）或字面量。 */
  readonly expression: string;
  readonly method: HttpMethod;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  /** 出站请求体。 */
  readonly body?: B | undefined;
  /** 出站请求的期望响应（缺省无体 204）。 */
  readonly output?: OutputDecl | undefined;
  readonly errors?: readonly StatusErrorClass[] | undefined;
}

/** 一个 webhook 的声明。 */
export interface ApiWebhookOptions<B extends BodyDecl | undefined = BodyDecl | undefined> {
  readonly method: HttpMethod;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  /** 出站请求体。 */
  readonly body?: B | undefined;
  readonly output?: OutputDecl | undefined;
  readonly errors?: readonly StatusErrorClass[] | undefined;
}

type CallbackBodyValue<B> =
  B extends BodyDecl<infer _K, infer S> ? (S extends z.ZodType ? z.output<S> : unknown) : void;

/** 一个 callback 发送器：`callbacks.onDone(body, { signal? })`。 */
export type ApiCallbackSender<B> = (
  body: CallbackBodyValue<B>,
  options?: OutboundCallOptions,
) => Promise<unknown>;

/** 一个 operation 的 `callbacks` 发送器表（handler 的第二参数）。 */
export type CallbackSendersOf<C> = {
  readonly [K in keyof C]: C[K] extends ApiCallbackOptions<infer B> ? ApiCallbackSender<B> : never;
};

/** `@ApiRoute` 的选项。 */
export interface ApiRouteOptions<
  Decl extends InputDecls = InputDecls,
  Out extends OutputDecl = OutputDecl,
  Cb extends Record<string, ApiCallbackOptions> = Record<string, ApiCallbackOptions>,
> {
  readonly method: HttpMethod;
  /** 组内相对路径（以 `/` 开头，模板变量写 `{name}`）。 */
  readonly path: string;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly tags?: readonly string[] | undefined;
  readonly deprecated?: boolean | undefined;
  readonly security?: ApiSecurity | undefined;
  readonly externalDocs?: ApiExternalDocs | undefined;
  readonly input?: Decl | undefined;
  readonly output: Out;
  readonly errors?: readonly StatusErrorClass[] | undefined;
  readonly callbacks?: Cb | undefined;
}

/** `@ApiGroup` 的选项。 */
export interface ApiGroupOptions<
  W extends Record<string, ApiWebhookOptions> = Record<string, ApiWebhookOptions>,
> {
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly info?: ApiInfo | undefined;
  readonly tags?: readonly ApiTag[] | undefined;
  readonly servers?: readonly ApiServer[] | undefined;
  readonly security?: ApiSecurity | undefined;
  /** 组级 middleware 令牌：输入并进每个 operation，运行时按数组顺序执行。 */
  readonly middleware?: readonly Function[] | undefined;
  /** 顶层 webhooks 声明。 */
  readonly webhooks?: W | undefined;
}

const kRoute = Symbol("zephyr.api.route");

interface RouteMark {
  readonly method: HttpMethod;
  readonly path: string;
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly tags?: readonly string[] | undefined;
  readonly deprecated?: boolean | undefined;
  readonly security?: ApiSecurity | undefined;
  readonly externalDocs?: ApiExternalDocs | undefined;
  readonly params: readonly ApiParamMeta[];
  readonly ownParamKeys: readonly string[];
  readonly request?: ApiBodyMeta | undefined;
  readonly response: ApiBodyMeta;
  readonly errors: readonly StatusErrorClass[];
  readonly callbacks: readonly ApiCallbackMeta[];
}

const contractMetas = new WeakMap<Function, ApiGroupMeta>();

function nameOf(target: Function): string {
  return typeof target.name === "string" && target.name !== "" ? target.name : "<anonymous>";
}

/**
 * 声明一个 api-group：`group` 与 `version` 是路径段（`/api/{group}/{version}`）。
 * @param group - 组名（路径段）。
 * @param version - 版本（路径段，如 `v1`）。
 * @param options - 组的文档面、middleware 与 webhooks。
 * @returns 类装饰器。
 */
export function ApiGroup<
  W extends Record<string, ApiWebhookOptions> = Record<string, ApiWebhookOptions>,
>(group: string, version: string, options: ApiGroupOptions<W> = {}): ClassDecorator {
  const ref: ApiGroupRef = apiGroupRefOf(group, version);
  return (target) => {
    const label = "@ApiGroup " + group + "/" + version + " (" + nameOf(target) + ")";
    const middlewareTokens = options.middleware ?? [];
    const middlewareInputs: ApiParamMeta[] = [];
    const middlewareErrors: StatusErrorClass[] = [];
    for (const token of middlewareTokens) {
      const meta = apiMiddlewareOf(token, label);
      middlewareInputs.push(...meta.input);
      middlewareErrors.push(...meta.errors);
    }
    const routes: ApiRouteMeta[] = [];
    const proto: unknown = Reflect.get(target, "prototype");
    if (isObject(proto)) {
      for (const name of Object.getOwnPropertyNames(proto)) {
        if (name === "constructor") continue;
        const member: unknown = Reflect.get(proto, name);
        if (typeof member !== "function") continue;
        const mark: unknown = Reflect.get(member, kRoute);
        if (!isRouteMark(mark)) continue;
        assertPathParams(label + "." + name, mark);
        const params = [...middlewareInputs, ...mark.params];
        assertUniqueParams(label + "." + name, params);
        routes.push({
          operationId: name,
          method: mark.method,
          path: mark.path,
          ...(mark.summary === undefined ? {} : { summary: mark.summary }),
          ...(mark.description === undefined ? {} : { description: mark.description }),
          ...(mark.tags === undefined ? {} : { tags: mark.tags }),
          ...(mark.deprecated === undefined ? {} : { deprecated: mark.deprecated }),
          ...(mark.security === undefined ? {} : { security: mark.security }),
          ...(mark.externalDocs === undefined ? {} : { externalDocs: mark.externalDocs }),
          params,
          ownParamKeys: mark.ownParamKeys,
          ...(mark.request === undefined ? {} : { request: mark.request }),
          response: mark.response,
          errors: dedupeClasses([...mark.errors, ...middlewareErrors]),
          middleware: middlewareTokens,
          callbacks: mark.callbacks,
        });
      }
    }
    const webhooks = compileWebhooks(options.webhooks, label);
    if (routes.length === 0 && webhooks.length === 0) {
      throw new Error(
        label + ": 没有声明任何路由或 webhook；方法加 @ApiRoute({ method, path, input, output })",
      );
    }
    const meta: ApiGroupMeta = {
      group: ref,
      ...(options.summary === undefined ? {} : { summary: options.summary }),
      ...(options.description === undefined ? {} : { description: options.description }),
      ...(options.info === undefined ? {} : { info: options.info }),
      ...(options.tags === undefined ? {} : { tags: options.tags }),
      ...(options.servers === undefined ? {} : { servers: options.servers }),
      ...(options.security === undefined ? {} : { security: options.security }),
      middleware: middlewareTokens,
      routes,
      webhooks,
    };
    contractMetas.set(target, meta);
  };
}

/** 路由装饰器的签名（编译期守卫挂在第三参上）。 */
export type ApiRouteDecorator<
  Decl extends InputDecls,
  Out extends OutputDecl,
  Cb extends Record<string, ApiCallbackOptions>,
> = <Params extends object, Ret>(
  target: object,
  propertyKey: string | symbol,
  // 第三参只声明 `value`（不用 `TypedPropertyDescriptor`）：旧式方法装饰器的描述符类型对 `set` 做逆变检查，
  // 而契约方法可以只写一参 `(params)`，两者对不上；`value` 的协变位置让 1 参与 2 参签名都成立。
  descriptor: {
    readonly value?: (params: Params, callbacks: CallbackSendersOf<Cb>) => Ret;
  } & RouteGuard<Params, Decl, Out, Ret>,
) => void;

/**
 * 声明一个 operation（方法名就是 `operationId`）。
 * @param route - method / path / 元信息 / input / output / errors / callbacks。
 * @returns 方法装饰器。
 */
export function ApiRoute<
  const Decl extends InputDecls = {},
  const Out extends OutputDecl = OutputDecl,
  const Cb extends Record<string, ApiCallbackOptions> = {},
>(route: ApiRouteOptions<Decl, Out, Cb>): ApiRouteDecorator<Decl, Out, Cb> {
  const label = '@ApiRoute "' + route.method + " " + route.path + '"';
  const compiled = compileRoute(route, label);
  return (target, propertyKey, descriptor) => {
    const member: unknown = descriptor.value ?? Reflect.get(target, propertyKey);
    if (typeof member !== "function") {
      throw new Error(label + ": @ApiRoute 只能打在方法上");
    }
    if (Reflect.get(member, kRoute) !== undefined) {
      throw new Error(
        label + ": 一个方法只能有一个 @ApiRoute；拆成多个方法，各自的方法名才是唯一的 operationId",
      );
    }
    Object.defineProperty(member, kRoute, { value: compiled, configurable: true });
  };
}

function compileRoute<
  Decl extends InputDecls,
  Out extends OutputDecl,
  Cb extends Record<string, ApiCallbackOptions>,
>(route: ApiRouteOptions<Decl, Out, Cb>, label: string): RouteMark {
  const params: ApiParamMeta[] = [];
  const ownParamKeys: string[] = [];
  let request: ApiBodyMeta | undefined;
  for (const [key, decl] of Object.entries(route.input ?? {})) {
    ownParamKeys.push(key);
    if (decl.kind === "param") {
      params.push(paramMetaOf(key, decl));
      continue;
    }
    if (key !== "body") {
      throw new Error(label + ': body 参数的键必须是 "body"，拿到 "' + key + '"');
    }
    if (decl.kind === "sse") {
      throw new Error(
        label +
          ": input.body 不能用 Content.Sse；请求体是单段体，用 Content.Json / Content.Text / Content.Bytes",
      );
    }
    if (decl.kind === "empty") {
      throw new Error(
        label + ": input.body 不能用 Content.Empty；Empty 只作 output，没有请求体就省掉 input.body",
      );
    }
    request = bodyMetaOf(decl, "request");
  }
  const path = normalizePath(route.path, label);
  const response = outputMetaOf(route.output);
  const errors = route.errors ?? [];
  assertStatusErrorClasses(errors, label);
  const callbacks = compileCallbacks(route.callbacks, label);
  return {
    method: route.method,
    path,
    ...(route.summary === undefined ? {} : { summary: route.summary }),
    ...(route.description === undefined ? {} : { description: route.description }),
    ...(route.tags === undefined ? {} : { tags: route.tags }),
    ...(route.deprecated === undefined ? {} : { deprecated: route.deprecated }),
    ...(route.security === undefined ? {} : { security: route.security }),
    ...(route.externalDocs === undefined ? {} : { externalDocs: route.externalDocs }),
    params,
    ownParamKeys,
    ...(request === undefined ? {} : { request }),
    response,
    errors,
    callbacks,
  };
}

function compileCallbacks(
  callbacks: Record<string, ApiCallbackOptions> | undefined,
  label: string,
): readonly ApiCallbackMeta[] {
  const out: ApiCallbackMeta[] = [];
  for (const [name, decl] of Object.entries(callbacks ?? {})) {
    const where = label + " callbacks." + name;
    const expression = decl.expression.trim();
    if (expression === "") throw new Error(where + ": expression 不能为空");
    const request = decl.body === undefined ? undefined : requestBodyOf(decl.body, where);
    const errors = decl.errors ?? [];
    assertStatusErrorClasses(errors, where);
    out.push({
      name,
      expression,
      method: decl.method,
      ...(decl.summary === undefined ? {} : { summary: decl.summary }),
      ...(decl.description === undefined ? {} : { description: decl.description }),
      ...(request === undefined ? {} : { request }),
      response: outputMetaOf(decl.output ?? Content.Empty()),
      errors,
    });
  }
  return out;
}

function compileWebhooks(
  webhooks: Record<string, ApiWebhookOptions> | undefined,
  label: string,
): readonly ApiWebhookMeta[] {
  const out: ApiWebhookMeta[] = [];
  for (const [name, decl] of Object.entries(webhooks ?? {})) {
    const where = label + " webhooks." + name;
    const request = decl.body === undefined ? undefined : requestBodyOf(decl.body, where);
    const errors = decl.errors ?? [];
    assertStatusErrorClasses(errors, where);
    out.push({
      name,
      method: decl.method,
      ...(decl.summary === undefined ? {} : { summary: decl.summary }),
      ...(decl.description === undefined ? {} : { description: decl.description }),
      ...(request === undefined ? {} : { request }),
      response: outputMetaOf(decl.output ?? Content.Empty()),
      errors,
    });
  }
  return out;
}

function requestBodyOf(decl: BodyDecl, label: string): ApiBodyMeta {
  if (decl.kind === "sse") {
    throw new Error(label + ": 出站请求体不能用 Content.Sse");
  }
  if (decl.kind === "empty") {
    throw new Error(label + ": 出站请求体不能用 Content.Empty；没有请求体就省掉 body");
  }
  return bodyMetaOf(decl, "request");
}

function normalizePath(path: string, label: string): string {
  if (!path.startsWith("/")) throw new Error(label + ': path 必须以 / 开头（拿到 "' + path + '"）');
  if (path.includes("?")) throw new Error(label + ': path 不能带查询串（拿到 "' + path + '"）');
  return path;
}

/**
 * 路径模板变量（`{name}`）。
 * @param path - 路径。
 * @returns 变量名（按出现顺序）。
 */
export function templateVariablesOf(path: string): readonly string[] {
  const names: string[] = [];
  for (const match of path.matchAll(/\{([^}]+)\}/gu)) {
    const name = match[1];
    if (name !== undefined) names.push(name);
  }
  return names;
}

function assertPathParams(label: string, mark: RouteMark): void {
  const variables = templateVariablesOf(mark.path);
  const declared = mark.params.filter((p) => p.location === "path").map((p) => p.name);
  const same =
    variables.length === declared.length &&
    variables.every((name, index) => name === declared[index]);
  if (!same) {
    throw new Error(
      label +
        ": 路径模板变量 [" +
        variables.join(", ") +
        "] 与 Param.Path 的名字 [" +
        declared.join(", ") +
        "] 不一致（数量与顺序都要对齐）",
    );
  }
}

function assertUniqueParams(label: string, params: readonly ApiParamMeta[]): void {
  const keys = new Set<string>();
  const wire = new Set<string>();
  for (const param of params) {
    if (keys.has(param.key)) throw new Error(label + ': 参数键 "' + param.key + '" 声明了两次');
    keys.add(param.key);
    const slot = param.location + ":" + param.name;
    if (wire.has(slot)) {
      throw new Error(
        label + ": " + param.location + ' 位置的参数 "' + param.name + '" 声明了两次',
      );
    }
    wire.add(slot);
  }
}

function dedupeClasses(classes: readonly StatusErrorClass[]): readonly StatusErrorClass[] {
  return [...new Set(classes)];
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function isRouteMark(value: unknown): value is RouteMark {
  return isObject(value) && Array.isArray(Reflect.get(value, "params"));
}

/**
 * 一个 api 契约类的声明面（没写 `@ApiGroup` 就抛）。
 * @param contract - 契约类。
 * @returns 组元数据。
 */
export function apiContractOf(contract: Function): ApiGroupMeta {
  const meta = contractMetas.get(contract);
  if (meta === undefined) {
    throw new Error("apiContractOf: " + nameOf(contract) + " 没有 @ApiGroup 声明");
  }
  return meta;
}

/**
 * 一个类是不是某个 api-group的契约（带 `@ApiGroup` 的类）。
 * @param value - 类。
 * @returns 是不是 api 契约。
 */
export function isApiContract(value: Function): boolean {
  return contractMetas.has(value);
}

/** middleware 的实现实例（给 `ApiRouter.attach` 的第三参）。 */
export type { ApiMiddleware };
