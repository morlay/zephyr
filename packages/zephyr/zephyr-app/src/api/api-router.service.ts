// api-group的载体实现：路由表、严格输入解析、middleware 顺序执行、响应编码（含 SSE）、
// 每组 `openapi.json` 现算与统一错误体。
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  inject,
  Injectable,
  Logger,
  type Context,
  type OnDispose,
  type OnInit,
} from "@morlay/zephyr";
import { z } from "zod";
import { classNameOf, isObjectLike, isRecord, propertyOf } from "@morlay/zephyr-app/contract";
import { apiContractOf } from "./api-annotation.ts";
import { DEFAULT_API_BASE_PATH, endpointPathOf, type ApiGroupRef } from "./api-group.ts";
import type { ApiBodyMeta, ApiParamMeta, ApiRouteMeta, ApiSchema, HttpMethod } from "./api-meta.ts";
import { ApiRouter, type AttachedRoute } from "./api-router.ts";
import { responseStatusOf } from "./content.ts";
import type { ApiMiddleware } from "./middleware.ts";
import { nodeRequestOf, writeRouterResponse } from "./node-bridge.ts";
import { openApiDocumentOf, type OpenApiDocument } from "./openapi.ts";
import { callbacksOf } from "./outbound.ts";
import { resultKindOf } from "./result.ts";
import { sseResponse } from "./sse.ts";
import {
  failureResponse,
  MethodNotAllowed,
  ValidationError,
  type StatusErrorDescriptor,
} from "./status-error.ts";

/** 路径模板变量：`{name}`。 */
const TEMPLATE_VARIABLE = /\{([^}]+)\}/gu;
/** 整数文本：只收 `^-?\d+$`（不做隐式强转）。 */
const INTEGER_TEXT = /^-?\d+$/u;
/** 数量文本：整数或小数（允许指数）。 */
const DECIMAL_TEXT = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/u;
/** openapi.json 的保留文件名（每组一份）。 */
const OPENAPI_FILE = "/openapi.json";

interface OperationIdOwner {
  readonly label: string;
  readonly route: string;
}

interface RouteMatcher {
  readonly regex: RegExp;
  readonly names: readonly string[];
}

interface RouteRecord {
  readonly method: HttpMethod;
  readonly path: string;
  readonly groupKey: string;
  readonly label: string;
  readonly operationId: string;
  readonly route: ApiRouteMeta;
  readonly provider: object;
  readonly middleware: readonly ApiMiddleware[];
  readonly matcher: RouteMatcher | undefined;
}

interface GroupEntry {
  readonly ref: ApiGroupRef;
  readonly openapiPath: string;
  readonly contracts: Function[];
}

interface PendingRoute {
  readonly route: ApiRouteMeta;
  readonly path: string;
  readonly key: string;
  readonly label: string;
  readonly middleware: readonly ApiMiddleware[];
}

interface MatchedRoute {
  readonly entry: RouteRecord;
  readonly params: Readonly<Record<string, string>>;
}

/**
 * 默认载体：路由表 + 严格解析 + middleware + 响应编码 + 每组 `openapi.json` 现算。
 *
 * 两个宿主形态共用同一份载体：
 * - 本仓 `ConnectionDefault`（自己形态）：在 `/api` 前缀 handler 里直接问 {@link handle}；
 * - dsh 宿主形态（没有 `ConnectionDefault` 行）：上游 `client-connection` 的 `/api` 前缀行把请求
 *   经 `connection/request` waterfall 递过来，本行在 {@link onInit} 里监听并结算认领的路径。
 */
@Injectable()
export class ApiRouterDefault extends ApiRouter implements OnInit, OnDispose {
  private readonly logger = inject(Logger);

  private readonly entries: RouteRecord[] = [];

  private readonly staticRoutes = new Map<string, Map<string, RouteRecord>>();

  private readonly templateRoutes: RouteRecord[] = [];

  /** `method + 规范化路径` → 挂载方（重复路由判据）。 */
  private readonly occupied = new Map<string, string>();

  /** 组 → operationId → 挂载方（同组 operationId 唯一）。 */
  private readonly operationIdOwners = new Map<string, Map<string, OperationIdOwner>>();

  private readonly groups = new Map<string, GroupEntry>();

  /** `/api/{group}/{version}/openapi.json` → 组键。 */
  private readonly openapiPaths = new Map<string, string>();

  /** `connection/request` waterfall 的注销函数（`onDispose` 里调）。 */
  private unsubscribe: (() => boolean) | undefined;

  private readonly logError = (error: unknown): void => {
    this.logger.error(
      "[api] 处理器抛出意外错误：%s",
      error instanceof Error ? (error.stack ?? error.message) : String(error),
    );
  };

  attach(
    contract: Function,
    provider: object,
    middleware: readonly ApiMiddleware[] = [],
  ): () => void {
    const meta = apiContractOf(contract);
    const contractName = classNameOf(contract);
    const groupKey = meta.group.group + "/" + meta.group.version;
    const openapiPath = endpointPathOf(DEFAULT_API_BASE_PATH, meta.group, OPENAPI_FILE);
    const occupied = new Map(this.occupied);
    const owners = new Map(this.operationIdOwners.get(groupKey) ?? []);
    const pending: PendingRoute[] = [];

    for (const route of meta.routes) {
      const path = endpointPathOf(DEFAULT_API_BASE_PATH, meta.group, route.path);
      const label = contractName + "." + route.operationId;
      if (path === openapiPath) {
        throw new Error(
          '"' + label + '": 路径 "' + path + '" 是 api-group的保留路径（每组一份 openapi.json）',
        );
      }
      const key = route.method + " " + normalizedTemplate(path);
      const owner = occupied.get(key);
      if (owner !== undefined) {
        throw new Error(
          '"' +
            label +
            '": 路由 "' +
            route.method +
            " " +
            path +
            '" 已被 "' +
            owner +
            '" 挂载（method + path 只能有一个实现）',
        );
      }
      occupied.set(key, label);
      const used = owners.get(route.operationId);
      if (used !== undefined) {
        throw new Error(
          '"' +
            label +
            '": operationId "' +
            route.operationId +
            '" 在组 "' +
            groupKey +
            '" 内重复（已被 "' +
            used.label +
            '" 用于 "' +
            used.route +
            '"）',
        );
      }
      owners.set(route.operationId, { label, route: route.method + " " + route.path });
      pending.push({ route, path, key, label, middleware: middlewareOf(route, middleware, label) });
    }

    // 校验全过之后才动表：失败时不留半提交路由。
    const group = this.ensureGroup(groupKey, meta.group, openapiPath);
    group.contracts.push(contract);
    const created: RouteRecord[] = [];
    for (const item of pending) {
      const record: RouteRecord = {
        method: item.route.method,
        path: item.path,
        groupKey,
        label: item.label,
        operationId: item.route.operationId,
        route: item.route,
        provider,
        middleware: item.middleware,
        matcher: hasTemplateVariables(item.path) ? compileMatcher(item.path) : undefined,
      };
      created.push(record);
      this.insert(record, item.key);
    }

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      for (const record of created) this.remove(record);
      const opened = this.groups.get(groupKey);
      if (opened !== undefined) {
        const at = opened.contracts.indexOf(contract);
        if (at >= 0) opened.contracts.splice(at, 1);
        if (opened.contracts.length === 0) {
          this.groups.delete(groupKey);
          this.openapiPaths.delete(openapiPath);
        }
      }
    };
  }

  /**
   * 监听 dsh 宿主形态的 `connection/request` waterfall。
   *
   * 准入由宿主 webserver 的 `auth: "required"`（`webserver/authorize`）完成，这里不再调 `admit`。
   * 不认领的路径直接 `next()` 放行，**不读请求体**：`next()` 之后上游 bridge 还要从同一个 `req` 读体。
   * @param ctx - 本行的 ctx。
   */
  onInit(ctx: Context): void {
    this.unsubscribe = ctx.on("connection/request", (req, res, next) =>
      this.dispatchNodeRequest(req, res, next),
    );
  }

  onDispose(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  /**
   * 这条路径是否由本载体认领（已注册路由或某组 `openapi.json`）。
   * @param pathname - 请求路径（不含查询串）。
   * @returns 认领时 `true`。
   */
  claims(pathname: string): boolean {
    return this.openapiPaths.has(pathname) || this.matchPath(pathname).length > 0;
  }

  async handle(request: Request): Promise<Response | undefined> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    const openapiGroupKey = this.openapiPaths.get(pathname);
    if (openapiGroupKey !== undefined) {
      if (method !== "GET") return this.methodNotAllowed(["GET"], pathname, method);
      const group = this.groups.get(openapiGroupKey);
      if (group !== undefined) return Response.json(openApiDocumentOf(group.contracts));
    }

    const matched = this.matchPath(pathname);
    if (matched.length === 0) return undefined;
    const hit = matched.find((item) => item.entry.method === method);
    if (hit === undefined) {
      const allowed = [...new Set(matched.map((item) => item.entry.method))].sort();
      return this.methodNotAllowed(allowed, pathname, method);
    }
    return await this.invoke(hit.entry, request, hit.params);
  }

  openApiOf(group: string, version: string): OpenApiDocument | undefined {
    const entry = this.groups.get(group + "/" + version);
    if (entry === undefined) return undefined;
    return openApiDocumentOf(entry.contracts);
  }

  routes(): readonly AttachedRoute[] {
    return this.entries.map((entry) => ({
      method: entry.method,
      path: entry.path,
      handler: (request, params) => this.invoke(entry, request, params),
    }));
  }

  private ensureGroup(groupKey: string, ref: ApiGroupRef, openapiPath: string): GroupEntry {
    const opened = this.groups.get(groupKey);
    if (opened !== undefined) return opened;
    const created: GroupEntry = { ref, openapiPath, contracts: [] };
    this.groups.set(groupKey, created);
    this.openapiPaths.set(openapiPath, groupKey);
    return created;
  }

  private insert(record: RouteRecord, occupiedKey: string): void {
    this.entries.push(record);
    this.occupied.set(occupiedKey, record.label);
    let owners = this.operationIdOwners.get(record.groupKey);
    if (owners === undefined) {
      owners = new Map<string, OperationIdOwner>();
      this.operationIdOwners.set(record.groupKey, owners);
    }
    owners.set(record.operationId, {
      label: record.label,
      route: record.method + " " + record.route.path,
    });
    if (record.matcher === undefined) {
      let byMethod = this.staticRoutes.get(record.path);
      if (byMethod === undefined) {
        byMethod = new Map<string, RouteRecord>();
        this.staticRoutes.set(record.path, byMethod);
      }
      byMethod.set(record.method, record);
    } else {
      this.templateRoutes.push(record);
    }
  }

  private remove(record: RouteRecord): void {
    const at = this.entries.indexOf(record);
    if (at >= 0) this.entries.splice(at, 1);
    if (record.matcher === undefined) {
      const byMethod = this.staticRoutes.get(record.path);
      if (byMethod !== undefined) {
        if (byMethod.get(record.method) === record) byMethod.delete(record.method);
        if (byMethod.size === 0) this.staticRoutes.delete(record.path);
      }
    } else {
      const index = this.templateRoutes.indexOf(record);
      if (index >= 0) this.templateRoutes.splice(index, 1);
    }
    const key = record.method + " " + normalizedTemplate(record.path);
    if (this.occupied.get(key) === record.label) this.occupied.delete(key);
    const owners = this.operationIdOwners.get(record.groupKey);
    if (owners !== undefined && owners.get(record.operationId)?.label === record.label) {
      owners.delete(record.operationId);
      if (owners.size === 0) this.operationIdOwners.delete(record.groupKey);
    }
  }

  private matchPath(pathname: string): readonly MatchedRoute[] {
    const matched: MatchedRoute[] = [];
    const statics = this.staticRoutes.get(pathname);
    if (statics !== undefined) {
      for (const entry of statics.values()) matched.push({ entry, params: {} });
    }
    for (const entry of this.templateRoutes) {
      if (entry.matcher === undefined) continue;
      const params = matchTemplate(entry.matcher, pathname);
      if (params !== undefined) matched.push({ entry, params });
    }
    return matched;
  }

  private methodNotAllowed(allowed: readonly string[], pathname: string, method: string): Response {
    const response = failureResponse(
      new MethodNotAllowed('方法 "' + method + '" 不允许：' + pathname),
      this.logError,
    );
    response.headers.set("allow", allowed.join(", "));
    return response;
  }

  private async invoke(
    entry: RouteRecord,
    request: Request,
    pathParams: Readonly<Record<string, string>>,
  ): Promise<Response> {
    try {
      const url = new URL(request.url);
      const args = await this.collectArguments(entry, request, url, pathParams);
      for (const middleware of entry.middleware) {
        const short = await middleware.handle(request);
        if (short !== undefined) return short;
      }
      const target = propertyOf(entry.provider, entry.operationId);
      if (typeof target !== "function") {
        throw new Error(
          '"' + entry.label + '": provider 上没有实现方法 "' + entry.operationId + '"',
        );
      }
      const callbacks = callbacksOf(entry.route.callbacks, {
        url,
        headers: request.headers,
        body: args.body,
        pathParams,
      });
      const result: unknown = await Reflect.apply(target, entry.provider, [args, callbacks]);
      return encodeResponse(entry, result);
    } catch (error) {
      return failureResponse(error, this.logError);
    }
  }

  private async collectArguments(
    entry: RouteRecord,
    request: Request,
    url: URL,
    pathParams: Readonly<Record<string, string>>,
  ): Promise<Record<string, unknown>> {
    const route = entry.route;
    const own = new Set(route.ownParamKeys);
    const descriptors: StatusErrorDescriptor[] = [];
    const args: Record<string, unknown> = {};
    const source: ParamSource = {
      url,
      headers: request.headers,
      cookies: parseCookies(request.headers.get("cookie")),
      pathParams,
    };

    for (const param of route.params) {
      if (!own.has(param.key)) continue;
      const decoded = decodeParam(param, source);
      if (decoded.state === "missing") {
        // 缺值时按 schema 补默认值（`z.number().default(20)`）；schema 不接受 undefined 才按必填处理。
        const filled = parseWithSchema(param.schema, undefined);
        if (filled.ok) {
          if (filled.value !== undefined) args[param.key] = filled.value;
          continue;
        }
        if (param.required) {
          descriptors.push({
            code: "MISSING_PARAMETER",
            message: "missing required " + param.location + ' parameter "' + param.name + '"',
            location: param.location,
            pointer: "/" + param.name,
          });
        }
        continue;
      }
      if (decoded.state === "invalid") {
        descriptors.push(invalidParamDescriptor(param, decoded.reason));
        continue;
      }
      args[param.key] = decoded.value;
    }

    await readRequestBody(route, request, args, descriptors);
    if (descriptors.length > 0) {
      throw new ValidationError("request validation failed", descriptors);
    }
    return args;
  }

  /**
   * dsh 宿主形态的一条 `/api` 请求：认领就结算并写回，不认领原样放行。
   * @param req - node 请求。
   * @param res - node 响应。
   * @param next - waterfall 的下一层（上游 bridge）。
   */
  private async dispatchNodeRequest(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => Promise<void>,
  ): Promise<void> {
    // **先判路径再读体**：不认领的路径连错误处理都不介入，原样交回上游。
    if (!this.claims(pathnameOf(req))) {
      await next();
      return;
    }
    try {
      const request = await nodeRequestOf(req);
      const response = await this.handle(request);
      if (response === undefined) {
        await next();
        return;
      }
      await writeRouterResponse(res, request.method, response, (error) => {
        this.logger.error("[api] /api 的流式写回失败：%s", String(error));
      });
    } catch (error) {
      // 单条请求失败不该把宿主带走：头未发时补 500，记一条日志。
      this.logger.error("[api] /api 请求处理失败：%s", String(error));
      if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      if (!res.writableEnded) res.end("api-group 处理失败\n");
    }
  }
}

/**
 * 请求路径（不含查询串）。
 * @param req - node 请求。
 * @returns 路径部分（无查询串）。
 */
function pathnameOf(req: IncomingMessage): string {
  return (req.url ?? "/").split("?")[0] ?? "/";
}

/** 组级 middleware 的实例匹配：按声明顺序逐个 `instanceof` 找到实参里的那一个。 */
function middlewareOf(
  route: ApiRouteMeta,
  instances: readonly ApiMiddleware[],
  label: string,
): readonly ApiMiddleware[] {
  return route.middleware.map((token) => {
    const instance = instances.find((candidate) => candidate instanceof token);
    if (instance === undefined) {
      const name = functionNameOf(token);
      throw new Error(
        '"' +
          label +
          '": 声明了 middleware "' +
          name +
          '"，但 attach 的实例里没有它——传 attach(contract, provider, [inject(' +
          name +
          ")])",
      );
    }
    return instance;
  });
}

function functionNameOf(value: Function): string {
  const name = propertyOf(value, "name");
  return typeof name === "string" && name !== "" ? name : "<anonymous>";
}

function normalizedTemplate(path: string): string {
  return path.replace(TEMPLATE_VARIABLE, "{}");
}

function hasTemplateVariables(path: string): boolean {
  return /\{[^}]+\}/u.test(path);
}

function compileMatcher(path: string): RouteMatcher {
  const names: string[] = [];
  let source = "";
  let last = 0;
  for (const match of path.matchAll(TEMPLATE_VARIABLE)) {
    const index = match.index;
    source += escapeRegExp(path.slice(last, index));
    names.push(match[1] ?? "");
    source += "([^/]+)";
    last = index + match[0].length;
  }
  source += escapeRegExp(path.slice(last));
  return { regex: new RegExp("^" + source + "$", "u"), names };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function matchTemplate(
  matcher: RouteMatcher,
  pathname: string,
): Readonly<Record<string, string>> | undefined {
  const match = matcher.regex.exec(pathname);
  if (match === null) return undefined;
  const params: Record<string, string> = {};
  for (const [index, name] of matcher.names.entries()) {
    params[name] = decodeSegment(match[index + 1] ?? "");
  }
  return params;
}

function decodeSegment(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

type WireKind = "scalar" | "array" | "object";
type WireScalarType = "integer" | "number" | "boolean" | "string" | "other";

interface WireShape {
  readonly kind: WireKind;
  readonly type: WireScalarType;
  readonly itemsType: WireScalarType;
  readonly properties: Readonly<Record<string, WireScalarType>>;
}

interface ParamSource {
  readonly url: URL;
  readonly headers: Headers;
  readonly cookies: ReadonlyMap<string, string>;
  readonly pathParams: Readonly<Record<string, string>>;
}

type Decoded =
  | { readonly state: "missing" }
  | { readonly state: "invalid"; readonly reason: string }
  | { readonly state: "value"; readonly value: unknown };

type ParseOutcome =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly reason: string };

const MISSING: Decoded = { state: "missing" };

function invalid(reason: string): Decoded {
  return { state: "invalid", reason };
}

function jsonSchemaOf(schema: ApiSchema): unknown {
  try {
    return z.toJSONSchema(schema, { unrepresentable: "any" });
  } catch {
    return undefined;
  }
}

/** 从 zod schema 的 JSON Schema 形态读线上类型（只在解析参数时用）。 */
function wireShapeOf(schema: ApiSchema): WireShape {
  const json = jsonSchemaOf(schema);
  const rawType = propertyOf(json, "type");
  if (rawType === "array") {
    return {
      kind: "array",
      type: "other",
      itemsType: scalarTypeOf(propertyOf(propertyOf(json, "items"), "type")),
      properties: {},
    };
  }
  if (rawType === "object") {
    const rawProperties = propertyOf(json, "properties");
    const properties: Record<string, WireScalarType> = {};
    if (isRecord(rawProperties)) {
      for (const [key, value] of Object.entries(rawProperties)) {
        properties[key] = scalarTypeOf(propertyOf(value, "type"));
      }
    }
    return { kind: "object", type: "other", itemsType: "other", properties };
  }
  return { kind: "scalar", type: scalarTypeOf(rawType), itemsType: "other", properties: {} };
}

function scalarTypeOf(raw: unknown): WireScalarType {
  if (raw === "integer") return "integer";
  if (raw === "number") return "number";
  if (raw === "boolean") return "boolean";
  if (raw === "string") return "string";
  return "other";
}

interface IssueLike {
  readonly path?: readonly unknown[] | undefined;
  readonly message?: string | undefined;
}

function parseWithSchema(schema: ApiSchema, raw: unknown): ParseOutcome {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  return { ok: false, reason: messageOfIssue(parsed.error.issues[0]) };
}

function parseBody(schema: ApiSchema | undefined, raw: unknown): ParseOutcome {
  if (schema === undefined) return { ok: true, value: raw };
  return parseWithSchema(schema, raw);
}

function messageOfIssue(issue: IssueLike | undefined): string {
  if (issue === undefined) return "invalid value";
  return typeof issue.message === "string" ? issue.message : "invalid value";
}

function pointerOfIssue(issue: IssueLike | undefined): string | undefined {
  if (issue === undefined) return undefined;
  const path = issue.path;
  if (path === undefined || path.length === 0) return undefined;
  let pointer = "";
  for (const segment of path) pointer += "/" + escapePointer(String(segment));
  return pointer;
}

function escapePointer(segment: string): string {
  return segment.replace(/~/gu, "~0").replace(/\//gu, "~1");
}

function literalOfType(type: WireScalarType, text: string): ParseOutcome {
  if (type === "integer") {
    return INTEGER_TEXT.test(text)
      ? { ok: true, value: Number(text) }
      : { ok: false, reason: "expected an integer, got " + JSON.stringify(text) };
  }
  if (type === "number") {
    return DECIMAL_TEXT.test(text)
      ? { ok: true, value: Number(text) }
      : { ok: false, reason: "expected a number, got " + JSON.stringify(text) };
  }
  if (type === "boolean") {
    if (text === "true") return { ok: true, value: true };
    if (text === "false") return { ok: true, value: false };
    return { ok: false, reason: 'expected "true" or "false", got ' + JSON.stringify(text) };
  }
  return { ok: true, value: text };
}

function validateRaw(schema: ApiSchema, raw: unknown): Decoded {
  const parsed = parseWithSchema(schema, raw);
  if (parsed.ok) return { state: "value", value: parsed.value };
  return invalid(parsed.reason);
}

function decodeScalar(schema: ApiSchema, type: WireScalarType, text: string): Decoded {
  if (type === "other") {
    // 联合 / 无类型信息：依次试 number / boolean / string，第一个满足 schema 的算数。
    const candidates: unknown[] = [];
    if (INTEGER_TEXT.test(text) || DECIMAL_TEXT.test(text)) candidates.push(Number(text));
    if (text === "true" || text === "false") candidates.push(text === "true");
    candidates.push(text);
    let reason = "invalid value";
    for (const candidate of candidates) {
      const parsed = parseWithSchema(schema, candidate);
      if (parsed.ok) return { state: "value", value: parsed.value };
      reason = parsed.reason;
    }
    return invalid(reason);
  }
  const literal = literalOfType(type, text);
  if (!literal.ok) return invalid(literal.reason);
  return validateRaw(schema, literal.value);
}

function decodeParam(param: ApiParamMeta, source: ParamSource): Decoded {
  const shape = wireShapeOf(param.schema);
  if (param.location === "query") {
    if (shape.kind === "array") {
      const values = source.url.searchParams.getAll(param.name);
      if (values.length === 0) return MISSING;
      const items: unknown[] = [];
      for (const text of values) {
        const item = literalOfType(shape.itemsType, text);
        if (!item.ok) return invalid(item.reason);
        items.push(item.value);
      }
      return validateRaw(param.schema, items);
    }
    if (shape.kind === "object") {
      const fields = queryFieldsOf(source.url, param.name);
      if (fields.length === 0) return MISSING;
      const record: Record<string, unknown> = {};
      for (const [field, text] of fields) {
        const item = literalOfType(shape.properties[field] ?? "other", text);
        if (!item.ok) return invalid(item.reason);
        record[field] = item.value;
      }
      return validateRaw(param.schema, record);
    }
    const text = source.url.searchParams.get(param.name);
    if (text === null) return MISSING;
    return decodeScalar(param.schema, shape.type, text);
  }
  const text = rawTextOf(param, source);
  if (text === undefined) return MISSING;
  if (shape.kind === "array") {
    const parts = text === "" ? [] : text.split(",");
    const items: unknown[] = [];
    for (const part of parts) {
      const item = literalOfType(shape.itemsType, part);
      if (!item.ok) return invalid(item.reason);
      items.push(item.value);
    }
    return validateRaw(param.schema, items);
  }
  if (shape.kind === "object") {
    const parts = text === "" ? [] : text.split(",");
    const record: Record<string, unknown> = {};
    for (let index = 0; index + 1 < parts.length; index += 2) {
      const field = parts[index] ?? "";
      const raw = parts[index + 1] ?? "";
      const item = literalOfType(shape.properties[field] ?? "other", raw);
      if (!item.ok) return invalid(item.reason);
      record[field] = item.value;
    }
    return validateRaw(param.schema, record);
  }
  return decodeScalar(param.schema, shape.type, text);
}

function rawTextOf(param: ApiParamMeta, source: ParamSource): string | undefined {
  if (param.location === "path") return source.pathParams[param.name];
  if (param.location === "header") return source.headers.get(param.name) ?? undefined;
  return source.cookies.get(param.name);
}

function queryFieldsOf(url: URL, name: string): readonly (readonly [string, string])[] {
  const prefix = name + "[";
  const fields: Array<readonly [string, string]> = [];
  for (const [key, value] of url.searchParams) {
    if (!key.startsWith(prefix) || !key.endsWith("]")) continue;
    fields.push([key.slice(prefix.length, -1), value]);
  }
  return fields;
}

function parseCookies(header: string | null): ReadonlyMap<string, string> {
  const cookies = new Map<string, string>();
  if (header === null) return cookies;
  for (const piece of header.split(";")) {
    const index = piece.indexOf("=");
    if (index < 0) continue;
    const name = piece.slice(0, index).trim();
    if (name === "") continue;
    cookies.set(name, piece.slice(index + 1).trim());
  }
  return cookies;
}

async function readRequestBody(
  route: ApiRouteMeta,
  request: Request,
  args: Record<string, unknown>,
  descriptors: StatusErrorDescriptor[],
): Promise<void> {
  const meta = route.request;
  if (meta === undefined) return;
  if (meta.kind === "bytes") {
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength === 0) {
      descriptors.push(missingBodyDescriptor(route));
      return;
    }
    const parsed = parseBody(meta.schema, new Uint8Array(buffer));
    if (!parsed.ok) {
      descriptors.push(invalidBodyDescriptor(parsed.reason, undefined));
      return;
    }
    args.body = parsed.value;
    return;
  }
  const text = await request.text();
  if (text === "") {
    descriptors.push(missingBodyDescriptor(route));
    return;
  }
  if (meta.kind === "text") {
    const parsed = parseBody(meta.schema, text);
    if (!parsed.ok) {
      descriptors.push(invalidBodyDescriptor(parsed.reason, undefined));
      return;
    }
    args.body = parsed.value;
    return;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    descriptors.push({
      code: "INVALID_JSON",
      message: "request body is not valid JSON",
      location: "body",
    });
    return;
  }
  const schema = meta.schema;
  if (schema === undefined) {
    args.body = raw;
    return;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    descriptors.push(invalidBodyDescriptor(messageOfIssue(first), pointerOfIssue(first)));
    return;
  }
  // zod 的 safeParse 会补上 schema 默认值（请求解析的语义）。
  args.body = parsed.data;
}

function missingBodyDescriptor(route: ApiRouteMeta): StatusErrorDescriptor {
  return {
    code: "MISSING_PARAMETER",
    message: 'missing required body for "' + route.operationId + '"',
    location: "body",
  };
}

function invalidBodyDescriptor(reason: string, pointer: string | undefined): StatusErrorDescriptor {
  return {
    code: "INVALID_BODY",
    message: "request body does not match the declared schema",
    description: reason,
    location: "body",
    ...(pointer === undefined ? {} : { pointer }),
  };
}

function invalidParamDescriptor(param: ApiParamMeta, reason: string): StatusErrorDescriptor {
  return {
    code: "INVALID_PARAMETER",
    message: "invalid " + param.location + ' parameter "' + param.name + '"',
    description: reason,
    location: param.location,
    pointer: "/" + param.name,
  };
}

function encodeResponse(entry: RouteRecord, result: unknown): Response {
  const kind = resultKindOf(result);
  if (kind === undefined) {
    throw new Error(
      '"' +
        entry.label +
        '" 必须返回 ok(...) / stream(...) / noContent(...) 的产物；拿到 ' +
        typeof result,
    );
  }
  const meta = entry.route.response;
  const body = propertyOf(result, "body");
  const rawStatus = propertyOf(result, "status");
  const status = typeof rawStatus === "number" ? rawStatus : responseStatusOf(meta);
  const headers = stringRecordOf(propertyOf(result, "headers"));

  if (meta.kind === "empty") {
    return new Response(null, {
      status,
      ...(headers === undefined ? {} : { headers: { ...headers } }),
    });
  }
  if (meta.kind === "sse") {
    if (kind !== "stream" || !isAsyncIterable(body)) {
      throw new Error(
        '"' + entry.label + '" 声明 output: Content.Sse(...)，必须返回 stream(...) 的迭代器',
      );
    }
    return sseResponse(body, { status, ...(headers === undefined ? {} : { headers }) });
  }
  if (meta.kind === "text") {
    if (typeof body !== "string") {
      throw new Error(
        '"' +
          entry.label +
          '" 声明 output: Content.Text()，body 必须是 string；拿到 ' +
          typeof body,
      );
    }
    return bodyResponse(body, meta.contentType, status, headers);
  }
  if (meta.kind === "bytes") {
    if (!(body instanceof Uint8Array)) {
      throw new Error(
        '"' +
          entry.label +
          '" 声明 output: Content.Bytes(...)，body 必须是 Uint8Array；拿到 ' +
          typeof body,
      );
    }
    return bodyResponse(new Uint8Array(body), meta.contentType, status, headers);
  }
  const validated = validatedJson(entry, meta, body);
  const text = JSON.stringify(validated);
  if (text === undefined) {
    throw new Error(
      '"' +
        entry.label +
        '" 的响应体不是 JSON 可序列化的值；无体响应请声明 output: Content.Empty()',
    );
  }
  return bodyResponse(text, meta.contentType, status, headers);
}

/**
 * 响应体按 `output` schema 校验后原样发出。**不补默认值**：默认值是请求解析的语义；
 * 实现返回的对象可能是上游冻结过的值，写回默认值会直接抛 read-only 错误。
 */
function validatedJson(entry: RouteRecord, meta: ApiBodyMeta, value: unknown): unknown {
  const schema = meta.schema;
  if (schema === undefined) return value;
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new Error(
      'response of "' +
        entry.label +
        '" does not match the declared output schema: ' +
        messageOfIssue(parsed.error.issues[0]),
    );
  }
  return value;
}

function bodyResponse(
  body: BodyInit,
  contentType: string,
  status: number,
  headers: Readonly<Record<string, string>> | undefined,
): Response {
  const outHeaders = new Headers();
  if (headers !== undefined) {
    for (const [name, value] of Object.entries(headers)) outHeaders.set(name, value);
  }
  if (!outHeaders.has("content-type")) outHeaders.set("content-type", withCharset(contentType));
  return new Response(body, { status, headers: outHeaders });
}

function withCharset(contentType: string): string {
  if (contentType === "" || contentType.includes("charset")) return contentType;
  if (contentType === "application/json" || contentType.startsWith("text/")) {
    return contentType + "; charset=utf-8";
  }
  return contentType;
}

function stringRecordOf(value: unknown): Readonly<Record<string, string>> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw === "string") out[key] = raw;
  }
  return out;
}

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return isObjectLike(value) && typeof Reflect.get(value, Symbol.asyncIterator) === "function";
}
