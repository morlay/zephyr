// 首页 showcase 的自动聚合：`showcases/*.tsx` 每个文件一份场景（命名导出 `meta` 与 `Scene`）。
// 不手写清单：加一个场景就是加一个文件；顺序由 `meta.order` 定。
import type { ReactNode } from "react";
import { gallerySlugOf } from "../catalog.ts";

/** 一个首页场景（元数据 + 场景组件）。 */
export interface GalleryShowcase {
  /** 场景 id（`data-showcase`，取文件名去 `Scene` 后缀再转 kebab）。 */
  readonly id: string;
  /** 页面顺序（小的在前）。 */
  readonly order: number;
  /** 场景标题。 */
  readonly title: string;
  /** 一句说明：这一屏在演示哪些组件怎么配合。 */
  readonly description: string;
  /** 相关组件名（首页据此画指向组件入口的链接）。 */
  readonly components: readonly string[];
  /** 场景本体。 */
  readonly Scene: () => ReactNode;
}

/** 一个场景文件导出的元数据（`export const meta` 的读口：收窄过的字段）。 */
interface GalleryShowcaseMeta {
  readonly order: number;
  readonly title: string;
  readonly description: string;
  readonly components: readonly string[];
}

const MODULES = import.meta.glob("./*.tsx", { eager: true });

/**
 * 模块命名空间的一个导出（`import.meta.glob` 给的是松散的模块对象，值读成 `unknown`）。
 * @param target - 模块命名空间。
 * @param key - 导出名。
 * @returns 导出值（类型未知）。
 */
function propertyOf(target: object, key: string): unknown {
  return Reflect.get(target, key);
}

/**
 * 一个值能不能当场景组件（场景文件写明 `export function Scene(): ReactNode`）。
 * @param value - 导出值。
 * @returns 是函数则为 true。
 */
function isScene(value: unknown): value is () => ReactNode {
  return typeof value === "function";
}

/**
 * 读一个场景的 `meta`（`title` / `description` 必填；`order` 缺省 100；`components` 缺省空表）。
 * @param value - `meta` 的导出值。
 * @returns 收窄过的元数据；不是对象或缺必填字段时是 `undefined`。
 */
function metaOf(value: unknown): GalleryShowcaseMeta | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const title = propertyOf(value, "title");
  const description = propertyOf(value, "description");
  if (typeof title !== "string" || typeof description !== "string") return undefined;
  const order = propertyOf(value, "order");
  const components = propertyOf(value, "components");
  return {
    order: typeof order === "number" ? order : 100,
    title,
    description,
    components: Array.isArray(components)
      ? components.filter((item: unknown): item is string => typeof item === "string")
      : [],
  };
}

/**
 * 一个场景文件 → 一个场景（没有 `Scene` / 缺 `meta` 就在装配期抛，不静默）。
 * @param path - 模块路径。
 * @param module - 模块命名空间。
 * @returns 场景。
 */
function showcaseOf(path: string, module: unknown): GalleryShowcase {
  const name = path
    .slice(path.lastIndexOf("/") + 1)
    .replace(/\.tsx$/u, "")
    .replace(/Scene$/u, "");
  const face = typeof module === "object" && module !== null ? module : undefined;
  const meta = face === undefined ? undefined : metaOf(propertyOf(face, "meta"));
  const Scene = face === undefined ? undefined : propertyOf(face, "Scene");
  if (!isScene(Scene))
    throw new Error(`[gallery] 场景 ${path} 没有命名导出的场景组件（\`export function Scene\`）`);
  if (meta === undefined) throw new Error(`[gallery] 场景 ${path} 缺 meta（title / description）`);
  return {
    id: gallerySlugOf(name),
    order: meta.order,
    title: meta.title,
    description: meta.description,
    components: meta.components,
    Scene,
  };
}

/** 首页的全部场景（按 `meta.order` 排序，同序按 id）。 */
export const GALLERY_SHOWCASES: readonly GalleryShowcase[] = Object.entries(MODULES)
  .map(([path, module]) => showcaseOf(path, module))
  .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
