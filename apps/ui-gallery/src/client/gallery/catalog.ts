// 组件目录的唯一来源：zephyr-ui 的 `__examples__`（`import.meta.glob` 自动聚合，键是文件名 = 组件名）
// 与组件 / 布局原语的 barrel 导出清单比对。**不手写名单、不手写分组**：分类就是示例住的那个目录。
//
// `__examples__` 非生产（跟组件放一起，不进发布物），只被这一份 glob 收；examples 不 import app，所以没有环。
// 新增一件组件而没补 example：它落进 `uncovered`——目录页画警示区、用例断言那个区为空（红）。
// 示例文件可另写一句 `export const meta = { description: "一句话" }`：目录卡片与详情页的一句话描述从它来，
// 缺就不画（不造占位）。
// 示例是**组件**（内部可以有 hooks）：详情页用 `<Example key={组件名} />` 渲染，不当普通函数调用。
import type { ComponentType } from "react";

/** 大分类的 id（示例住哪两个目录就归哪两类）。 */
export type GalleryCategoryId = "components" | "layouts";

/** 未陈列分组的 id（目录页的警示区与 `data-group` 用它）。 */
export const UNCOVERED_GROUP = "uncovered";

/** 未陈列分组的标题。 */
export const UNCOVERED_TITLE = "未陈列";

/** 独立页面容器名：它住 `ui/components/`（不在布局 barrel 里），示例按布局类放 `layouts/__examples__`。 */
const PAGE_LAYOUT_NAME = "PageLayout";

/** 示例目录里的共享展示壳文件名（不是一件组件的示例，聚合时跳过）。 */
const SHARED_EXAMPLE = "shared";

// 跨包到 zephyr-ui 的 barrel 与 examples（app 的 gallery 目录 5 层到仓库根）。
// ⚠️ `import.meta.glob` 的 pattern 必须是字面量（不能拼接常量），所以四条各自写全。
/** 组件 barrel 的导出（自动清单：不手写组件名）。 */
const COMPONENT_BARREL = import.meta.glob(
  "../../../../../packages/zephyr/zephyr-ui/src/components/components/index.ts",
  { eager: true },
);

/** 布局原语 barrel 的导出（自动清单：不手写原语名）。 */
const LAYOUT_BARREL = import.meta.glob(
  "../../../../../packages/zephyr/zephyr-ui/src/components/layouts/index.ts",
  { eager: true },
);

/** 组件的示例（`components/__examples__/<Component>.tsx` 的默认导出）。 */
const COMPONENT_EXAMPLES = import.meta.glob(
  "../../../../../packages/zephyr/zephyr-ui/src/components/components/__examples__/*.tsx",
  { eager: true },
);

/** 布局原语与 `PageLayout` 的示例（`layouts/__examples__/<Name>.tsx` 的默认导出）。 */
const LAYOUT_EXAMPLES = import.meta.glob(
  "../../../../../packages/zephyr/zephyr-ui/src/components/layouts/__examples__/*.tsx",
  { eager: true },
);

/** 一件组件在目录里的身份。 */
export interface GalleryCatalogEntry {
  /** 组件名（自动清单里的名字，如 `ToggleGroup`；地址段是它派出来的 kebab）。 */
  readonly name: string;
  /** 地址段（`/components/<slug>`）。 */
  readonly slug: string;
  /** 所属大分类 id（未陈列的是 {@link UNCOVERED_GROUP}）。 */
  readonly category: string;
  /** 有没有示例（没有示例的是未陈列）。 */
  readonly covered: boolean;
  /** 一句话描述（示例文件 `meta.description`；没写时缺省，页面不画占位）。 */
  readonly description?: string;
}

/** 一个分组在目录页里的样子（分组标题 + 它的条目）。 */
export interface GalleryCatalogGroup {
  readonly id: string;
  readonly title: string;
  readonly entries: readonly GalleryCatalogEntry[];
}

/** 目录索引：分组、全部条目、未陈列与「组件名 → 示例组件」的查表。 */
export interface GalleryCatalog {
  readonly groups: readonly GalleryCatalogGroup[];
  readonly entries: readonly GalleryCatalogEntry[];
  readonly uncovered: readonly GalleryCatalogEntry[];
  /** 组件名 → 示例组件（用 `<Example key={组件名} />` 渲染；示例内部可以有 hooks）。 */
  readonly examples: ReadonlyMap<string, GalleryExample>;
}

/**
 * 一件组件的示例：**组件**，不是纯函数。
 *
 * 用 `<Example key={组件名} />` 渲染（`key` 让换组件时整棵示例重建）。示例内部可以有 hooks（如
 * `ChoiceGroup` 的 `ChoiceDemo` 用 `useState`）——当普通函数调用会把那些 hooks 记到调用方（详情页）
 * 头上：`gallery-component` 这一个座位切组件时不重挂、只重渲染，hooks 数量 / 顺序一变 React 就抛
 * 「Rendered more hooks than during the previous render」。
 *
 * props 类型是空的（`Record<string, unknown>`，示例不收 props；`key` 是 React 的保留属性、走 `Attributes`）。
 */
export type GalleryExample = ComponentType<Record<string, unknown>>;

/** 一件组件在目录里的前后邻居（同一分类内按字母序相邻；首尾缺省）。 */
export interface GalleryPager {
  /** 上一件（同分类字母序的前一件；第一件时缺省）。 */
  readonly previous?: GalleryCatalogEntry;
  /** 下一件（同分类字母序的后一件；最后一件时缺省）。 */
  readonly next?: GalleryCatalogEntry;
}

/**
 * 组件名 → 地址段（kebab：`ToggleGroup` → `toggle-group`、`PageLayout` → `page-layout`）。
 * @param name - 组件名。
 * @returns 地址段。
 */
export function gallerySlugOf(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/gu, "$1-$2").toLowerCase();
}

/**
 * 值是不是 React 认的组件（函数组件 / 类组件 / forwardRef 与 memo 的产物）。
 * @param value - 任意导出值。
 * @returns 是组件为 `true`。
 */
function isComponentLike(value: unknown): boolean {
  if (typeof value === "function") return true;
  if (typeof value !== "object" || value === null) return false;
  return typeof Reflect.get(value, "$$typeof") === "symbol";
}

/**
 * 一份 barrel 命名空间里的组件名（字母序）。
 * @param modules - `import.meta.glob` 收的模块表（键是路径）。
 * @returns 组件名清单。
 */
function exportedComponentNames(modules: Readonly<Record<string, unknown>>): readonly string[] {
  const names = new Set<string>();
  for (const module of Object.values(modules)) {
    if (typeof module !== "object" || module === null) continue;
    for (const [name, value] of Object.entries(module)) {
      if (isComponentLike(value)) names.add(name);
    }
  }
  return [...names].sort((left, right) => left.localeCompare(right));
}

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
 * 一个值能不能当示例组件（示例文件写明 `export const example: () => ReactNode`，gallery 用 JSX 渲染它）。
 * @param value - 导出值。
 * @returns 是函数则为 true。
 */
function isExample(value: unknown): value is GalleryExample {
  return typeof value === "function";
}

/**
 * 一份示例文件的一句话描述（可选命名导出 `export const meta = { description: "…" }`）。
 * @param module - 示例模块（`import.meta.glob` 收的命名空间）。
 * @param path - 示例文件路径（诊断信息里点名用）。
 * @returns 一句话描述；没写 `meta.description` 时是 `undefined`。
 * @throws `meta` 不是对象、或 `description` 不是非空字符串（写错就在装配期炸，不静默）。
 */
function descriptionOf(module: unknown, path: string): string | undefined {
  if (typeof module !== "object" || module === null) return undefined;
  const meta = propertyOf(module, "meta");
  if (meta === undefined) return undefined;
  if (typeof meta !== "object" || meta === null)
    throw new Error(
      `[gallery] 示例 ${path} 的 meta 不是对象（\`export const meta = { description: "…" }\`）`,
    );
  const description = propertyOf(meta, "description");
  if (description === undefined) return undefined;
  if (typeof description !== "string" || description.trim() === "")
    throw new Error(`[gallery] 示例 ${path} 的 meta.description 不是非空字符串`);
  return description.trim();
}

/**
 * 示例目录 → 组件名 → 示例组件（键取文件名去扩展名；共享展示壳跳过）。
 * @param modules - `import.meta.glob` 收的模块表（键是路径）。
 * @param label - 诊断用的目录名。
 * @returns 组件名 → 示例组件，以及组件名 → 一句话描述（没写 `meta.description` 的组件不在表里）。
 * @throws 某个示例文件没有命名导出 `example`（写错了就在装配期炸，不静默）。
 */
function exampleMapOf(
  modules: Readonly<Record<string, unknown>>,
  label: string,
): {
  readonly examples: ReadonlyMap<string, GalleryExample>;
  readonly descriptions: ReadonlyMap<string, string>;
} {
  const examples = new Map<string, GalleryExample>();
  const descriptions = new Map<string, string>();
  for (const [path, module] of Object.entries(modules)) {
    const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.tsx?$/u, "");
    if (name === SHARED_EXAMPLE) continue;
    const example =
      typeof module === "object" && module !== null ? propertyOf(module, "example") : undefined;
    if (!isExample(example))
      throw new Error(
        `[gallery] ${label} 的示例 ${path} 没有命名导出的示例组件（\`export const example\`）`,
      );
    examples.set(name, example);
    const description = descriptionOf(module, path);
    if (description !== undefined) descriptions.set(name, description);
  }
  return { examples, descriptions };
}

/** 组件面自动清单（`components` barrel 的值导出）。 */
const COMPONENT_NAMES: readonly string[] = exportedComponentNames(COMPONENT_BARREL);

/** 布局面自动清单（`layouts` barrel 的值导出 + 独立页面容器 `PageLayout`，字母序）。 */
const LAYOUT_NAMES: readonly string[] = [
  ...exportedComponentNames(LAYOUT_BARREL),
  PAGE_LAYOUT_NAME,
].sort((left, right) => left.localeCompare(right));

/** 组件面的示例。 */
const COMPONENT_EXAMPLES_OF = exampleMapOf(COMPONENT_EXAMPLES, "components/__examples__");

/** 布局面的示例。 */
const LAYOUT_EXAMPLES_OF = exampleMapOf(LAYOUT_EXAMPLES, "layouts/__examples__");

/**
 * `components/components/index.ts` 的全部组件名（自动收集）。
 * @returns 组件名清单（字母序）。
 */
export function galleryComponentNames(): readonly string[] {
  return COMPONENT_NAMES;
}

/**
 * 布局原语与独立页面容器的全部名字（自动收集）。
 * @returns 布局名清单（字母序）。
 */
export function galleryLayoutNames(): readonly string[] {
  return LAYOUT_NAMES;
}

/**
 * 建目录索引：把 barrel 清单与 examples 交叉，撞地址段 / 同名撞车当场抛。
 * @returns 目录索引。
 * @throws 两个组件名的地址段撞车、同一个名字在两个 barrel 里都有。
 */
function buildCatalog(): GalleryCatalog {
  const duplicated = COMPONENT_NAMES.filter((name) => LAYOUT_NAMES.includes(name));
  if (duplicated.length > 0)
    throw new Error(
      `[gallery] 这些名字同时出现在组件与布局两个 barrel 里：${duplicated.join("、")}`,
    );
  const slugOwner = new Map<string, string>();
  const entryOf = (
    name: string,
    category: string,
    covered: boolean,
    description: string | undefined,
  ): GalleryCatalogEntry => {
    const slug = gallerySlugOf(name);
    const previous = slugOwner.get(slug);
    if (previous !== undefined)
      throw new Error(`[gallery] "${previous}" 与 "${name}" 的地址段都是 "${slug}"`);
    slugOwner.set(slug, name);
    return { name, slug, category, covered, ...(description === undefined ? {} : { description }) };
  };
  const groups: GalleryCatalogGroup[] = [];
  const entries: GalleryCatalogEntry[] = [];
  const uncovered: GalleryCatalogEntry[] = [];
  const categories: readonly {
    readonly id: GalleryCategoryId;
    readonly title: string;
    readonly names: readonly string[];
    readonly examples: ReadonlyMap<string, GalleryExample>;
    readonly descriptions: ReadonlyMap<string, string>;
  }[] = [
    {
      id: "components",
      title: "组件",
      names: COMPONENT_NAMES,
      examples: COMPONENT_EXAMPLES_OF.examples,
      descriptions: COMPONENT_EXAMPLES_OF.descriptions,
    },
    {
      id: "layouts",
      title: "布局原语与页面容器",
      names: LAYOUT_NAMES,
      examples: LAYOUT_EXAMPLES_OF.examples,
      descriptions: LAYOUT_EXAMPLES_OF.descriptions,
    },
  ];
  for (const category of categories) {
    const groupEntries = category.names
      .filter((name) => category.examples.has(name))
      .map((name) => entryOf(name, category.id, true, category.descriptions.get(name)));
    groups.push({ id: category.id, title: category.title, entries: groupEntries });
    entries.push(...groupEntries);
    for (const name of category.names) {
      if (!category.examples.has(name))
        uncovered.push(entryOf(name, UNCOVERED_GROUP, false, undefined));
    }
  }
  if (uncovered.length > 0) {
    groups.push({ id: UNCOVERED_GROUP, title: UNCOVERED_TITLE, entries: uncovered });
    entries.push(...uncovered);
  }
  const examples = new Map<string, GalleryExample>([
    ...COMPONENT_EXAMPLES_OF.examples,
    ...LAYOUT_EXAMPLES_OF.examples,
  ]);
  return { groups, entries, uncovered, examples };
}

/** 目录索引的单例（懒建一次）。 */
let catalogCache: GalleryCatalog | undefined;

/**
 * 取目录索引（唯一入口）。
 * @returns 目录索引。
 */
export function galleryCatalog(): GalleryCatalog {
  catalogCache ??= buildCatalog();
  return catalogCache;
}

/**
 * 按地址段查一件组件（`/components/{name}` 的 `name`）。
 * @param slug - 地址段。
 * @returns 条目；不在目录里（未知 name）时是 `undefined`。
 */
export function galleryEntryOfSlug(slug: string): GalleryCatalogEntry | undefined {
  return galleryCatalog().entries.find((entry) => entry.slug === slug);
}

/**
 * 查一件组件的上下页（同一分类内按字母序相邻；首尾缺省）。
 * @param slug - 地址段。
 * @returns 前后邻居；目录里没有这个地址段时是 `undefined`。
 */
export function galleryPagerOf(slug: string): GalleryPager | undefined {
  const catalog = galleryCatalog();
  const entry = catalog.entries.find((item) => item.slug === slug);
  if (entry === undefined) return undefined;
  const siblings = catalog.entries.filter((item) => item.category === entry.category);
  const at = siblings.findIndex((item) => item.slug === slug);
  const previous = at > 0 ? siblings[at - 1] : undefined;
  const next = siblings[at + 1];
  return {
    ...(previous === undefined ? {} : { previous }),
    ...(next === undefined ? {} : { next }),
  };
}
