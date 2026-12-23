// 路由表的解析、装配期校验与地址匹配（纯函数：不碰 DOM、不碰 history）。
//
// 匹配语义：段按 `/` 切分后逐段比较；**静态段优先于参数段**（`/conversations/new` 胜过
// `/conversations/{id}`）；未命中任何一条给 `undefined`（调用方 `replace` 到 `/`，不留后退项）。
// 设计见 `.agents/designs/20261222-前端路由机制.md`。
import {
  ROOT_PAGE_PATH,
  slotKeyOf,
  type PageRouteSlotSpec,
  type PageRouteSpec,
  type PageRouteTable,
  type RouterMatch,
  type RouterParams,
  type SlotClassLike,
} from "@morlay/zephyr-ui/contract";

/** 一条模式的段：静态段（字面量）或参数段（`{id}`）。 */
export type RouteSegment =
  | { readonly kind: "static"; readonly value: string }
  | { readonly kind: "param"; readonly name: string };

/** 解析过的一条路由：路由表里的那一条 + 它的段。 */
export interface ParsedRoute {
  /** 路由表里的那一条（值）。 */
  readonly spec: PageRouteSpec;
  /** 它的段（root 是空表）。 */
  readonly segments: readonly RouteSegment[];
}

/** root 条目的 `path`（与契约面的 `ROOT_PAGE_PATH` 同一个值，这里用短名）。 */
export const ROOT_PATH = ROOT_PAGE_PATH;

/** 参数段的写法：`{id}`（匹配器不扩语法：可选性由「地址少最后一段也算命中」与页面类的划分承担）。 */
const PARAM_SEGMENT = /^\{([A-Za-z_][A-Za-z0-9_]*)\}$/u;

/**
 * 一条 `path` 里的参数段名（`{id}` → `"id"`）。
 * @param path - 地址模式。
 * @returns 参数名清单（静态路径是空表）。
 */
export function routeParamNamesOf(path: string): readonly string[] {
  return segmentsOf(path).flatMap((segment) => (segment.kind === "param" ? [segment.name] : []));
}

/**
 * 一条 `slots` 关联项是不是 `{ position, param }`（位置类是函数，不是）。
 * @param item - 关联项。
 * @returns 是 `{ position, param }` 为 true。
 */
export function isSlotSpec(item: unknown): item is PageRouteSlotSpec {
  return typeof item === "object" && item !== null;
}

/**
 * 一条 `slots` 关联的位置键（顺带校验：不是 `@Slot` 声明过的位置类就抛）。
 * @param item - 关联项（位置类或 `{ position, param }`）。
 * @returns 位置键。
 * @throws 那个类没有 `@Slot` 声明。
 */
function positionKeyOf(item: SlotClassLike | PageRouteSlotSpec): string {
  return slotKeyOf(isSlotSpec(item) ? item.position : item);
}

/**
 * 把一条 `path` 解析成段。
 * @param path - 地址模式（`/` 开头或 `""`）。
 * @returns 段表（root 是空表）。
 * @throws `path` 形式非法（不以 `/` 开头、有空段、参数段写法不对）。
 */
function segmentsOf(path: string): readonly RouteSegment[] {
  if (path === ROOT_PATH) return [];
  if (!path.startsWith("/"))
    throw new Error(`[router] 路由表的 path 必须以 "/" 开头或为 ""（拿到 "${path}"）`);
  if (path.includes(".")) throw new Error(`[router] 路由表的 path 不支持 "."（拿到 "${path}"）`);
  const parts = path.slice(1).split("/");
  const segments: RouteSegment[] = [];
  for (const part of parts) {
    if (part === "") throw new Error(`[router] 路由表的 path 有空段（"${path}"）`);
    const param = PARAM_SEGMENT.exec(part);
    if (param !== null) {
      segments.push({ kind: "param", name: param[1] ?? "" });
      continue;
    }
    if (part.includes("{") || part.includes("}"))
      throw new Error(`[router] 路由表的参数段写法不对（"${path}" 的 "${part}"；参数段写 {id}）`);
    segments.push({ kind: "static", value: part });
  }
  return segments;
}

/**
 * 一条模式的去重键（段序列的规范化文本）。
 * @param segments - 段表。
 * @returns 去重键。
 */
function patternKeyOf(segments: readonly RouteSegment[]): string {
  return segments
    .map((segment) => (segment.kind === "static" ? `=${segment.value}` : `{${segment.name}}`))
    .join("/");
}

/**
 * 解析并校验路由表。
 * @param table - 路由表值。
 * @returns 解析过的路由（顺序同表）。
 * @throws `path` 形式非法，或两条是同一个模式。
 */
export function parseRouteTable(table: PageRouteTable): readonly ParsedRoute[] {
  const seen = new Map<string, string>();
  const routes: ParsedRoute[] = [];
  for (const spec of table) {
    const segments = segmentsOf(spec.path);
    // `slots` 关联的位置类必须是 `@Slot` 声明过的（写错在装配期就报错，不静默）。
    for (const item of spec.slots ?? []) positionKeyOf(item);
    const key = patternKeyOf(segments);
    const previous = seen.get(key);
    if (previous !== undefined)
      throw new Error(`[router] 路由表的模式重复："${previous}" 与 "${spec.path}" 是同一个模式`);
    seen.set(key, spec.path);
    routes.push({ spec, segments });
  }
  return routes;
}

/**
 * 一个地址路径的段（`/` 是空表）。
 * @param pathname - `location.pathname`。
 * @returns 段表。
 */
function addressSegmentsOf(pathname: string): readonly string[] {
  const trimmed = pathname.startsWith("/") ? pathname.slice(1) : pathname;
  return trimmed === "" ? [] : trimmed.split("/");
}

/**
 * 一个段是否匹配地址里对应的那一段。
 * @param segment - 模式的段。
 * @param part - 地址的段。
 * @returns 匹配为 true。
 */
function segmentMatches(segment: RouteSegment, part: string): boolean {
  return segment.kind === "static" ? segment.value === part : part !== "";
}

/**
 * 把地址的段收成参数表。
 * @param route - 命中的路由。
 * @param parts - 地址的段。
 * @returns 参数表（没有参数段时是空对象；地址缺某一段时那个参数不出现）。
 */
function paramsOf(route: ParsedRoute, parts: readonly string[]): RouterParams {
  const params: Record<string, string> = {};
  for (const [index, segment] of route.segments.entries()) {
    const part = parts[index];
    if (segment.kind === "param" && part !== undefined) params[segment.name] = part;
  }
  return params;
}

/**
 * `a` 是否比 `b` 更优先：逐段比，静态段胜参数段；同类继续比下一段；完全同类时表里先出现的那条胜。
 * @param a - 候选之一。
 * @param b - 候选之一。
 * @returns `a` 更优先为 true。
 */
function outranks(a: ParsedRoute, b: ParsedRoute): boolean {
  for (const [index, left] of a.segments.entries()) {
    const right = b.segments[index];
    if (right === undefined) return false;
    if (left.kind === right.kind) continue;
    return left.kind === "static";
  }
  return false;
}

/**
 * 一条路由的段是否匹配地址的段（逐段）。
 * @param segments - 模式的段。
 * @param parts - 地址的段。
 * @returns 全都匹配为 true。
 */
function segmentsMatch(segments: readonly RouteSegment[], parts: readonly string[]): boolean {
  return segments.every((segment, index) => segmentMatches(segment, parts[index] ?? ""));
}

/**
 * 一条路由的最后一段是不是参数段（地址少这一段时仍算命中，值由规范化补）。
 * @param route - 解析过的路由。
 * @returns 是则为 true。
 */
function endsWithParam(route: ParsedRoute): boolean {
  return route.segments[route.segments.length - 1]?.kind === "param";
}

/**
 * 按地址匹配路由。
 *
 * 两种命中：段数与每段都对上；或地址比模式少最后一段、而那一段是参数段（`/settings` 命中
 * `/settings/{section}`，那个参数不出现在 `params` 里，由调用方规范化补上）。精确命中优先。
 * @param routes - 解析过的路由（`parseRouteTable` 的产物）。
 * @param pathname - `location.pathname`。
 * @returns 命中结果；未命中任何一条时是 `undefined`。
 */
export function matchRoute(
  routes: readonly ParsedRoute[],
  pathname: string,
): RouterMatch | undefined {
  const parts = addressSegmentsOf(pathname);
  const exact: ParsedRoute[] = [];
  const short: ParsedRoute[] = [];
  for (const route of routes) {
    if (route.segments.length === parts.length) {
      if (segmentsMatch(route.segments, parts)) exact.push(route);
      continue;
    }
    if (
      route.segments.length === parts.length + 1 &&
      endsWithParam(route) &&
      segmentsMatch(route.segments.slice(0, parts.length), parts)
    )
      short.push(route);
  }
  const pool = exact.length > 0 ? exact : short;
  let best: ParsedRoute | undefined;
  for (const route of pool) {
    if (best === undefined || outranks(route, best)) best = route;
  }
  if (best === undefined) return undefined;
  return { route: best.spec, params: paramsOf(best, parts) };
}
