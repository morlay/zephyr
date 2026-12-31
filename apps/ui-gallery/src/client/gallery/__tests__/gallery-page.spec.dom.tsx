// 判据（按页面断言）：
// - 文档站外壳四页共用：顶栏（站名 + 一级导航 + 主题工具）、左侧导航（指南 / 组件 / 布局原语，当前项
//   aria-current="page"）、主内容（data-role="gallery-page" 与 data-page）与右侧本页目录（锚点是正文里的分节）；
// - 组件目录 /components 覆盖全部自动收集的组件（卡片含组件名与一句话描述，未陈列区为空、地址段唯一）；
// - 组件详情 /components/{name} 渲染面包屑 + 标题 + 一句话描述 + 「示例」分节 + TOC 锚 + 按字母序相邻的上下页；
// - 概览 / 只放场景 showcase（不放全部组件的状态矩阵），每个场景给指向组件入口的链接；
// - 主题 /theming 把原 theming 侧边栏搬成文档页（外观 / 字体 / token 覆盖层三节）；
// - 交互件在各自详情页真能交互。
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { onTestFinished } from "vitest";
import { Router, ThemeClient, type RouterMatch } from "@morlay/zephyr-ui/contract";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { GalleryCatalogPage } from "../GalleryCatalogPage.tsx";
import { GalleryDetailPage } from "../GalleryDetailPage.tsx";
import { GalleryHomePage } from "../GalleryHomePage.tsx";
import { GalleryThemingPage } from "../GalleryThemingPage.tsx";
import {
  UNCOVERED_GROUP,
  galleryCatalog,
  galleryComponentNames,
  galleryEntryOfSlug,
  galleryLayoutNames,
  galleryPagerOf,
  gallerySlugOf,
} from "../catalog.ts";
import { GALLERY_SHOWCASES } from "../showcases/index.ts";
import { THEME_TOKENS } from "@morlay/zephyr-ui/theme";
import {
  setGalleryPlatform,
  type FontRole,
  type ThemeDefinition,
  type ThemePreference,
  type ThemeSnapshot,
  type ThemeTokenInspection,
  type ThemeTokenOverrides,
} from "../theme.ts";

/** 假主题服务返回的上游 token 目录（主题页不用它 —— 目录来自 our theming 的 THEME_TOKENS）。 */
const INSPECT_TOKENS: readonly ThemeTokenInspection[] = [
  {
    name: "--dsw-alias-bg-base",
    description: "Application base background.",
    valueType: "CSS color",
    requiresLightAndDark: true,
    cssVariable: "--dsw-alias-bg-base",
  },
];

/** 假主题服务记下的一次调用。 */
interface FakeThemeCalls {
  readonly setTheme: string[];
  readonly setFontSize: [string, number][];
  readonly setFontFamily: [string, string][];
  readonly overrides: { readonly source: string; readonly tokens: ThemeTokenOverrides }[];
  disposed: number;
}

/**
 * 初始主题快照（浅色、默认字号、空字体表）。
 * @returns 快照。
 */
function initialSnapshot(): ThemeSnapshot {
  return {
    preference: "light",
    fontSizes: { text: 14, code: 11, terminal: 13 },
    fontFamilies: { text: "", code: "", terminal: "" },
    active: { id: "light", colorScheme: "light", tokens: {} },
    themes: [
      { id: "light", colorScheme: "light", tokens: {} },
      { id: "dark", colorScheme: "dark", tokens: {} },
    ],
    revision: 1,
  };
}

/** 一个最小 ThemeClient 替身（继承契约类，不注册服务）：记调用并把状态推进。 */
class FakeTheme extends ThemeClient {
  readonly calls: FakeThemeCalls = {
    setTheme: [],
    setFontSize: [],
    setFontFamily: [],
    overrides: [],
    disposed: 0,
  };

  private state: ThemeSnapshot = initialSnapshot();

  override getTheme(): ThemeSnapshot {
    return this.state;
  }

  override exportInspectTokens(): ThemeTokenInspection[] {
    return [...INSPECT_TOKENS];
  }

  override setTheme(id: string): void {
    this.calls.setTheme.push(id);
    const preference: ThemePreference =
      id === "dark" ? "dark" : id === "system" ? "system" : "light";
    this.state = { ...this.state, preference, revision: this.state.revision + 1 };
  }

  override setFontSize(role: FontRole, px: number): void {
    this.calls.setFontSize.push([role, px]);
    const fontSizes: Record<FontRole, number> = { ...this.state.fontSizes, [role]: px };
    this.state = { ...this.state, fontSizes, revision: this.state.revision + 1 };
  }

  override setFontFamily(role: FontRole, value: string): void {
    this.calls.setFontFamily.push([role, value]);
    const fontFamilies: Record<FontRole, string> = { ...this.state.fontFamilies, [role]: value };
    this.state = { ...this.state, fontFamilies, revision: this.state.revision + 1 };
  }

  override register(_definition: ThemeDefinition): () => void {
    return () => {};
  }

  override overrideTokens(source: string, tokens: ThemeTokenOverrides): () => void {
    this.calls.overrides.push({ source, tokens });
    return () => {
      this.calls.disposed += 1;
    };
  }
}

/**
 * 建一个假主题服务。
 * @returns 主题服务（契约类型）与调用记录。
 */
function fakeTheme(): { readonly theme: ThemeClient; readonly calls: FakeThemeCalls } {
  const theme = new FakeTheme();
  return { theme, calls: theme.calls };
}

/** 一个最小 Router 替身：给定匹配结果，push / replace 记下来，use 模拟地址变化。 */
class FakeRouter extends Router {
  readonly pushed: string[] = [];
  readonly replaced: string[] = [];

  private current: RouterMatch | undefined;

  private readonly listeners = new Set<() => void>();

  constructor(match: RouterMatch | undefined) {
    super();
    this.current = match;
  }

  match(): RouterMatch | undefined {
    return this.current;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  query(): ReturnType<Router["query"]> {
    return { read: () => undefined, write: () => {}, entries: () => ({}) };
  }

  push(path: string): void {
    this.pushed.push(path);
  }

  replace(path: string): void {
    this.replaced.push(path);
  }

  subscribeApplied(): () => void {
    return () => {};
  }

  /**
   * 换一条匹配结果并通知（模拟地址变化）。
   * @param match - 新的匹配结果。
   */
  use(match: RouterMatch | undefined): void {
    this.current = match;
    for (const listener of this.listeners) listener();
  }
}

/** 概览页的匹配结果（root：path 为空、conversation 键）。 */
const HOME_MATCH: RouterMatch = { route: { path: "", key: "conversation" }, params: {} };

/** 组件目录的匹配结果。 */
const CATALOG_MATCH: RouterMatch = {
  route: { path: "/components", key: "gallery-components" },
  params: {},
};

/** 主题页的匹配结果。 */
const THEMING_MATCH: RouterMatch = {
  route: { path: "/theming", key: "gallery-theming" },
  params: {},
};

/**
 * 组件详情的匹配结果。
 * @param name - 地址段（kebab）。
 * @returns 匹配结果。
 */
function detailMatchOf(name: string): RouterMatch {
  return { route: { path: "/components/{name}", key: "gallery-component" }, params: { name } };
}

/**
 * 取一个必须存在的元素（缺了就让用例红）。
 * @param selector - CSS 选择器。
 * @param label - 诊断文案。
 * @returns 元素。
 */
function mustHave(selector: string, label: string): HTMLElement {
  const node = document.querySelector(selector);
  if (!(node instanceof HTMLElement)) throw new Error("缺 " + label + "（" + selector + "）");
  return node;
}

/**
 * 渲染一件组件的详情页（示例 + 上下页）。
 * @param slug - 地址段。
 * @param theme - 假主题服务。
 * @returns 这个页面的假路由面。
 */
function renderDetail(slug: string, theme: ThemeClient): FakeRouter {
  const router = new FakeRouter(detailMatchOf(slug));
  render(<GalleryDetailPage theme={theme} router={router} />);
  return router;
}

/**
 * 找「还开着」的浮层：关闭态有两种实现（从 DOM 卸载，或留 DOM 但带 hidden / data-closed），
 * 断言按「开着的那一个」写，两种实现都判得准。
 * @param role - 浮层的 data-role（drawer / alert-dialog）。
 * @returns 开着的那个元素，或 null。
 */
function openOverlayOf(role: string): Element | null {
  return document.querySelector("[data-role='" + role + "']:not([hidden]):not([data-closed])");
}

/** 自动清单里的全部组件名（组件 barrel + 布局 barrel，后者已含 PageLayout）。 */
const ALL_NAMES: readonly string[] = [...galleryComponentNames(), ...galleryLayoutNames()];

/** 「组件」分类的字母序条目（详情页上下页按它相邻）。 */
const COMPONENT_ENTRIES = galleryCatalog().entries.filter(
  (entry) => entry.category === "components",
);

describe("组件目录（/components）", () => {
  test("卡片覆盖全部自动收集的组件：组件名 + 一句话描述，地址段唯一，没有「未陈列」区", () => {
    const { theme } = fakeTheme();
    render(<GalleryCatalogPage theme={theme} router={new FakeRouter(CATALOG_MATCH)} />);
    expect(document.querySelector('[data-role="gallery-page"][data-page="catalog"]')).toBeTruthy();
    expect(galleryComponentNames().length).toBeGreaterThanOrEqual(20);
    for (const name of ALL_NAMES) {
      const card = mustHave(
        '[data-role="gallery-catalog-entry"][data-component="' + name + '"]',
        name + " 的目录卡片",
      );
      expect(card.getAttribute("data-slug"), name + " 的地址段").toBe(gallerySlugOf(name));
      // 卡片是一张能右键复制的链接（点击由 a 的 onClick 拦成 Router.push）。
      expect(card.tagName, name + " 的卡片要是链接").toBe("A");
      expect(card.getAttribute("href"), name + " 的卡片地址").toBe(
        "/components/" + gallerySlugOf(name),
      );
      // 卡片内容：组件名 + 一句话描述（全部补全了，缺一条这里就红）。
      const description = galleryEntryOfSlug(gallerySlugOf(name))?.description;
      expect(description, name + " 缺一句话描述（示例文件的 meta.description）").toBeTruthy();
      expect(card.textContent, name + " 的卡片文案").toContain(name);
      expect(card.textContent, name + " 的卡片描述").toContain(description ?? "");
    }
    // 新增一件组件而没补 example：未陈列区出现、这条断言红。
    expect(document.querySelector('[data-role="gallery-uncovered"]')).toBeNull();
    expect(galleryCatalog().uncovered).toEqual([]);
    // 大分类就是 examples 住的那两个目录。
    expect(
      galleryCatalog()
        .groups.filter((group) => group.id !== UNCOVERED_GROUP)
        .map((group) => group.id),
    ).toEqual(["components", "layouts"]);
    expect(document.querySelectorAll('[data-role="gallery-catalog-group"]').length).toBe(2);
    // 分组标题是 h2、锚点就是这两个分组（右侧 TOC 也指向它们）。
    for (const group of galleryCatalog().groups) {
      expect(
        mustHave('[data-group="' + group.id + '"] h2', group.id + " 的分组标题").textContent,
      ).toBe(group.title);
      expect(document.querySelector("#catalog-" + group.id)).toBeTruthy();
    }
    // 地址段两两不同，且反向查得回同一个组件。
    const slugs = galleryCatalog().entries.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const entry of galleryCatalog().entries) {
      expect(galleryEntryOfSlug(entry.slug)?.name, "反向查 " + entry.slug).toBe(entry.name);
    }
  });

  test("点卡片走 Router.push('/components/<kebab>')", () => {
    const { theme } = fakeTheme();
    const router = new FakeRouter(CATALOG_MATCH);
    render(<GalleryCatalogPage theme={theme} router={router} />);
    const card = mustHave(
      '[data-role="gallery-catalog-entry"][data-component="ToggleGroup"]',
      "ToggleGroup 的卡片",
    );
    fireEvent.click(card);
    expect(router.pushed).toEqual(["/components/toggle-group"]);
  });

  test("卡片上没有「查看示例」这类重复提示：整卡就是链接（hover 才有反馈）", () => {
    const { theme } = fakeTheme();
    render(<GalleryCatalogPage theme={theme} router={new FakeRouter(CATALOG_MATCH)} />);
    const page = mustHave('[data-role="gallery-page"]', "页面身份容器");
    expect(page.textContent).not.toContain("查看示例");
    for (const card of page.querySelectorAll('[data-role="gallery-catalog-entry"]')) {
      expect(card.textContent, card.getAttribute("data-component") + " 的卡片文案").not.toContain(
        "查看示例",
      );
    }
  });
});

describe("组件详情（/components/{name}）", () => {
  test("渲染文档页：面包屑 + 标题 + 一句话描述 + meta +「示例」分节 + TOC 锚", () => {
    const { theme } = fakeTheme();
    renderDetail("button", theme);
    expect(document.querySelector('[data-role="gallery-page"][data-page="detail"]')).toBeTruthy();
    expect(document.querySelector('[data-role="gallery-demo"][data-demo="Button"]')).toBeTruthy();
    expect(document.querySelector('[data-role="page-title"]')?.textContent).toBe("Button");
    const breadcrumb = mustHave('[data-role="gallery-breadcrumb"]', "面包屑");
    expect(breadcrumb.textContent).toContain("组件");
    expect(breadcrumb.textContent).toContain("Button");
    // 一句话描述与 meta（分类 · 地址段）跟在标题后面。
    const description = galleryEntryOfSlug("button")?.description;
    expect(description).toBeTruthy();
    const page = mustHave('[data-role="gallery-page"]', "页面身份容器");
    expect(page.textContent).toContain(description ?? "");
    expect(page.textContent).toContain("分类：组件 · 地址段：button");
    // 正文按 h2 分节：这一页只有「示例」一节，锚点与 TOC 对得上。
    const example = mustHave("#example", "示例分节");
    expect(example.querySelector("h2")?.textContent).toBe("示例");
    expect(example.querySelector('[data-role="gallery-demo"]')).toBeTruthy();
    const anchors = [
      ...mustHave('[data-role="gallery-toc"]', "本页目录").querySelectorAll("a"),
    ].map((node) => node.getAttribute("href"));
    expect(anchors).toEqual(["#example"]);
    // 详情页只有这一件的示例（不是整份矩阵）。
    expect(document.querySelectorAll('[data-role="gallery-demo"]').length).toBe(1);
  });

  test("侧栏当前项：这一页那一件是 aria-current=page，别的项没有", () => {
    const { theme } = fakeTheme();
    renderDetail("button", theme);
    const sidebar = mustHave('[data-role="gallery-sidebar"]', "左侧导航");
    const current = sidebar.querySelectorAll(
      '[data-role="gallery-sidenav-item"][aria-current="page"]',
    );
    expect(current.length, "侧栏只有这一件是当前项").toBe(1);
    expect(current[0]?.getAttribute("data-component")).toBe("Button");
    expect(current[0]?.getAttribute("data-slug")).toBe("button");
  });

  test("换地址段时跟着 Router 变化重渲染（不是只在挂载时读一次参数）", () => {
    const { theme } = fakeTheme();
    const router = renderDetail("button", theme);
    act(() => {
      router.use(detailMatchOf("toggle-group"));
    });
    expect(
      document.querySelector('[data-role="gallery-demo"][data-demo="ToggleGroup"]'),
    ).toBeTruthy();
    expect(document.querySelector('[data-role="page-title"]')?.textContent).toBe("ToggleGroup");
    // 侧栏的当前项跟着换到 ToggleGroup。
    expect(
      document
        .querySelector('[data-role="gallery-sidenav-item"][aria-current="page"]')
        ?.getAttribute("data-component"),
    ).toBe("ToggleGroup");
  });

  test("自动清单里每件组件都有 example 与一句话描述（详情页映射覆盖全部）", () => {
    const { examples, entries } = galleryCatalog();
    for (const name of ALL_NAMES) {
      expect(examples.has(name), "缺 " + name + " 的 example").toBe(true);
    }
    expect(entries.length).toBe(ALL_NAMES.length);
    for (const entry of entries) {
      expect(entry.description, entry.name + " 缺一句话描述").toBeTruthy();
    }
  });

  test("上下页按同一分类的字母序相邻：Button 的上一件是 Avatar、下一件是 Calendar", () => {
    const { theme } = fakeTheme();
    const router = renderDetail("button", theme);
    const pager = mustHave('[data-role="gallery-pager"]', "上下页");
    const prev = mustHave('[data-role="gallery-pager-prev"]', "上一件");
    const next = mustHave('[data-role="gallery-pager-next"]', "下一件");
    // 字母序（localeCompare）：Avatar → Button → Calendar。
    const names = COMPONENT_ENTRIES.map((entry) => entry.name);
    const at = names.indexOf("Button");
    expect(at).toBeGreaterThan(0);
    expect(prev.getAttribute("data-component")).toBe(names[at - 1]);
    expect(next.getAttribute("data-component")).toBe(names[at + 1]);
    // 轻量文档翻页：方向标签（「← 上一个」/「下一个 … →」）+ 组件名（名字是主字色那一块）。
    expect(prev.textContent).toContain("上一个");
    expect(prev.textContent).toContain("Avatar");
    expect(next.textContent).toContain("下一个");
    expect(next.textContent).toContain("Calendar");
    expect(pager.textContent).not.toContain("Previous");
    expect(pager.textContent).not.toContain("Next");
    expect(pager.getAttribute("aria-label")).toBe("上一件 / 下一件");
    // 点上下页走 Router.push；上下页就是侧栏那一列的相邻两件。
    fireEvent.click(next);
    fireEvent.click(prev);
    expect(router.pushed).toEqual(["/components/calendar", "/components/avatar"]);
    expect(pager.querySelectorAll("a").length).toBe(2);
  });

  test("上下页首尾缺省：第一件没有 Previous、最后一件没有 Next", () => {
    const first = COMPONENT_ENTRIES[0];
    const last = COMPONENT_ENTRIES[COMPONENT_ENTRIES.length - 1];
    if (first === undefined || last === undefined) throw new Error("缺组件清单");
    const { theme } = fakeTheme();
    renderDetail(first.slug, theme);
    expect(document.querySelector('[data-role="gallery-pager"]')).toBeTruthy();
    expect(document.querySelector('[data-role="gallery-pager-prev"]')).toBeNull();
    expect(document.querySelector('[data-role="gallery-pager-next"]')).toBeTruthy();
    expect(galleryPagerOf(first.slug)?.previous).toBeUndefined();
    // 换到最后一件事例：清掉上一棵树再渲染，断言只看新的这页。
    document.body.innerHTML = "";
    renderDetail(last.slug, theme);
    expect(document.querySelector('[data-role="gallery-pager-next"]')).toBeNull();
    expect(document.querySelector('[data-role="gallery-pager-prev"]')).toBeTruthy();
    expect(galleryPagerOf(last.slug)?.next).toBeUndefined();
  });

  test("未知 name：给未找到与回目录入口（地址不改、点按钮 push 到目录，也不画上下页与 TOC）", () => {
    const { theme } = fakeTheme();
    const router = renderDetail("nope", theme);
    expect(document.querySelector('[data-role="gallery-not-found"]')).toBeTruthy();
    expect(document.querySelector('[data-role="page-title"]')?.textContent).toBe("未找到组件");
    expect(document.querySelector('[data-role="gallery-demo"]')).toBeNull();
    expect(document.querySelector('[data-role="gallery-pager"]')).toBeNull();
    expect(document.querySelector('[data-role="gallery-toc"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "回到组件目录" }));
    expect(router.pushed).toEqual(["/components"]);
    expect(router.replaced, "宽松路由不改地址").toEqual([]);
  });
});

describe("示例是组件（hooks 归示例自己，不归详情页）", () => {
  test("/components/choice-group：带 hooks 的示例（ChoiceDemo 用 useState）正常渲染并能交互", () => {
    const { theme } = fakeTheme();
    renderDetail("choice-group", theme);
    const demo = mustHave(
      '[data-role="gallery-demo"][data-demo="ChoiceGroup"]',
      "ChoiceGroup 的示例卡",
    );
    expect(demo.textContent).toContain("单选 / 选中 + 推荐徽标");
    expect(demo.textContent).toContain("带推荐后缀时显示推荐徽标");
    expect(document.querySelector('[data-role="page-title"]')?.textContent).toBe("ChoiceGroup");
    // 示例的 hooks 归它自己：点选另一项能选中（状态在示例里，不在详情页上）。
    const [optionB] = within(demo).getAllByRole("radio", { name: /选项 B/u });
    if (optionB === undefined) throw new Error("缺选项 B 的单选");
    fireEvent.click(optionB);
    expect(optionB.getAttribute("aria-checked")).toBe("true");
  });

  test("座位不重挂、只换地址段：带 hooks 的示例 ↔ 无 hooks 的示例来回切不抛错", () => {
    const { theme } = fakeTheme();
    const router = renderDetail("choice-group", theme);
    expect(
      document.querySelector('[data-role="gallery-demo"][data-demo="ChoiceGroup"]'),
      "先画带 3 个 useState 的示例",
    ).toBeTruthy();
    // 切到无 hooks 的示例（Avatar）：示例若被当普通函数调用，hooks 数会从 3 掉到 0 →
    // React 抛「Rendered more hooks than during the previous render」（act 内抛错即这条用例红）。
    act(() => {
      router.use(detailMatchOf("avatar"));
    });
    expect(document.querySelector('[data-role="gallery-demo"][data-demo="Avatar"]')).toBeTruthy();
    expect(
      document.querySelector('[data-role="gallery-demo"][data-demo="ChoiceGroup"]'),
    ).toBeNull();
    // 再切回带 hooks 的示例：hooks 数从 0 回到 3 同样不能炸，示例内容照旧。
    act(() => {
      router.use(detailMatchOf("choice-group"));
    });
    const demo = mustHave(
      '[data-role="gallery-demo"][data-demo="ChoiceGroup"]',
      "切回来的 ChoiceGroup 示例卡",
    );
    expect(demo.textContent).toContain("多选 / 自定义答案行");
    expect(document.querySelector('[data-role="page-title"]')?.textContent).toBe("ChoiceGroup");
  });
});

describe("概览（/）的场景 showcase", () => {
  test("渲染全部场景，且不再渲染全部组件的状态矩阵", () => {
    const { theme } = fakeTheme();
    render(<GalleryHomePage theme={theme} router={new FakeRouter(HOME_MATCH)} />);
    expect(document.querySelector('[data-role="gallery-page"][data-page="home"]')).toBeTruthy();
    const showcases = [...document.querySelectorAll('[data-role="gallery-showcase"]')];
    expect(showcases.length).toBe(GALLERY_SHOWCASES.length);
    expect(showcases.length).toBeGreaterThanOrEqual(3);
    expect(
      document.querySelectorAll('[data-role="gallery-demo"]').length,
      "概览只放场景，不放组件状态矩阵",
    ).toBe(0);
    // 每个场景是 h2 分节、锚点与右侧 TOC 对得上。
    for (const showcase of GALLERY_SHOWCASES) {
      const section = mustHave("#showcase-" + showcase.id, showcase.id + " 的场景分节");
      expect(section.getAttribute("data-showcase")).toBe(showcase.id);
      expect(section.querySelector("h2")?.textContent).toBe(showcase.title);
    }
    const anchors = [
      ...mustHave('[data-role="gallery-toc"]', "本页目录").querySelectorAll("a"),
    ].map((node) => node.getAttribute("href"));
    expect(anchors).toEqual(GALLERY_SHOWCASES.map((showcase) => "#showcase-" + showcase.id));
  });

  test("每个场景给相关组件入口，点它走 Router.push('/components/<kebab>')", () => {
    const { theme } = fakeTheme();
    const router = new FakeRouter(HOME_MATCH);
    render(<GalleryHomePage theme={theme} router={router} />);
    const links = [...document.querySelectorAll('[data-role="gallery-showcase-link"]')];
    expect(links.length).toBeGreaterThanOrEqual(GALLERY_SHOWCASES.length);
    // 清单里的名字都必须是自动清单里的组件（否则概览画出的入口点不开）。
    for (const showcase of GALLERY_SHOWCASES) {
      expect(showcase.components.length, showcase.id + " 没有相关组件入口").toBeGreaterThan(0);
      for (const name of showcase.components) {
        expect(
          ALL_NAMES.includes(name),
          showcase.id + " 的相关组件 " + name + " 不在自动清单里",
        ).toBe(true);
      }
    }
    const [firstButton] = screen.getAllByRole("button", { name: "Button" });
    if (firstButton === undefined) throw new Error("缺 Button 的场景入口");
    fireEvent.click(firstButton);
    expect(router.pushed).toEqual(["/components/button"]);
  });

  test("场景真能交互：保存设置出横幅、切筛选改条数", () => {
    const { theme } = fakeTheme();
    render(<GalleryHomePage theme={theme} router={new FakeRouter(HOME_MATCH)} />);
    const inbox = document.querySelector('[data-role="gallery-scene-inbox"]');
    if (!(inbox instanceof HTMLElement)) throw new Error("缺列表工作台场景");
    expect(inbox.querySelectorAll("[data-item]").length).toBe(3);
    fireEvent.click(within(inbox).getByRole("tab", { name: "未读" }));
    expect(inbox.querySelectorAll("[data-item]").length).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "保存设置" }));
    expect(screen.getByText("设置已保存")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "恢复默认" }));
    expect(screen.getByText("已恢复默认")).toBeTruthy();
  });
});

describe("文档站外壳（四页共用）", () => {
  test("顶栏：站名回概览、一级导航三条链接，当前页 aria-current=page", () => {
    const { theme } = fakeTheme();
    const router = new FakeRouter(HOME_MATCH);
    render(<GalleryHomePage theme={theme} router={router} />);
    expect(document.querySelector('[data-role="gallery-app"]')).toBeTruthy();
    expect(document.querySelector('[data-role="gallery-content"]')).toBeTruthy();
    const topbar = mustHave('[data-role="gallery-topbar"]', "顶栏");
    const nav = mustHave('[data-role="gallery-topnav"]', "一级导航");
    const labels = [...nav.querySelectorAll("a")].map((node) => node.textContent);
    expect(labels).toEqual(["概览", "组件", "主题"]);
    // 概览页：「概览」是当前页，别的不是。
    expect(within(nav).getByRole("link", { name: "概览" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(within(nav).getByRole("link", { name: "组件" }).getAttribute("aria-current")).toBeNull();
    // 点「组件」/「主题」/ 站名都走 Router.push。
    fireEvent.click(within(nav).getByRole("link", { name: "组件" }));
    fireEvent.click(within(nav).getByRole("link", { name: "主题" }));
    fireEvent.click(within(topbar).getByRole("link", { name: "Zephyr UI" }));
    expect(router.pushed).toEqual(["/components", "/theming", "/"]);
  });

  test("顶栏的当前态跟着页面走：目录页「组件」高亮、主题页「主题」高亮", () => {
    const { theme } = fakeTheme();
    render(<GalleryCatalogPage theme={theme} router={new FakeRouter(CATALOG_MATCH)} />);
    const nav = mustHave('[data-role="gallery-topnav"]', "一级导航");
    expect(within(nav).getByRole("link", { name: "组件" }).getAttribute("aria-current")).toBe(
      "page",
    );
    document.body.innerHTML = "";
    render(<GalleryThemingPage theme={theme} router={new FakeRouter(THEMING_MATCH)} />);
    const nav2 = mustHave('[data-role="gallery-topnav"]', "一级导航");
    expect(within(nav2).getByRole("link", { name: "主题" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  test("左侧导航：指南三项 + 全部组件与布局原语（字母序），目录页高亮指南，点条目走 Router.push", () => {
    const { theme } = fakeTheme();
    const router = new FakeRouter(CATALOG_MATCH);
    render(<GalleryCatalogPage theme={theme} router={router} />);
    const sidebar = mustHave('[data-role="gallery-sidebar"]', "左侧导航");
    const items = [...sidebar.querySelectorAll('[data-role="gallery-sidenav-item"]')];
    // 指南三项在最前（概览 / 组件目录 / 主题），目录页的当前项是「组件目录」。
    const guides = items.filter((node) => node.getAttribute("data-component") === null);
    expect(guides.map((node) => node.textContent)).toEqual(["概览", "组件目录", "主题"]);
    expect(
      guides.find((node) => node.getAttribute("aria-current") === "page")?.textContent,
      "目录页的指南当前项",
    ).toBe("组件目录");
    // 组件 + 布局原语 = 自动清单的全部（字母序），每个条目带 data-component / data-slug / data-href。
    const entries = items.filter((node) => node.getAttribute("data-component") !== null);
    expect(entries.map((node) => node.getAttribute("data-component"))).toEqual(ALL_NAMES);
    for (const node of entries) {
      const slug = node.getAttribute("data-slug");
      expect(node.getAttribute("data-href"), slug + " 的地址").toBe("/components/" + slug);
      expect(node.getAttribute("aria-current"), "目录页不该高亮某一件组件").toBeNull();
    }
    fireEvent.click(
      mustHave('[data-role="gallery-sidenav-item"][data-component="Select"]', "Select 条目"),
    );
    expect(router.pushed).toEqual(["/components/select"]);
  });

  test("侧栏「搜索组件」过滤组件与布局原语两组条目、无命中给提示、清空恢复（指南组与当前项不动）", () => {
    const { theme } = fakeTheme();
    render(<GalleryCatalogPage theme={theme} router={new FakeRouter(CATALOG_MATCH)} />);
    const sidebar = mustHave('[data-role="gallery-sidebar"]', "左侧导航");
    const search = mustHave('[data-role="gallery-sidebar-search"]', "侧栏搜索框");
    expect(search.getAttribute("type")).toBe("search");
    expect(search.getAttribute("aria-label"), "搜索框的无障碍名").toBe("搜索组件");
    const entryNames = (): string[] =>
      [...sidebar.querySelectorAll('[data-role="gallery-sidenav-item"][data-component]')].map(
        (node) => node.getAttribute("data-component") ?? "",
      );
    const guideLabels = (): string[] =>
      [...sidebar.querySelectorAll('[data-role="gallery-sidenav-item"]')]
        .filter((node) => node.getAttribute("data-component") === null)
        .map((node) => node.textContent ?? "");
    expect(entryNames()).toEqual(ALL_NAMES);
    // 输入就筛：组件与布局原语两组都按名字（含地址段）匹配。
    fireEvent.change(search, { target: { value: "toggle" } });
    expect(entryNames()).toEqual(["Toggle", "ToggleGroup"]);
    expect(
      sidebar.querySelector('[data-role="gallery-sidenav-item"][data-component="Button"]'),
      "没命中的条目要收起来",
    ).toBeNull();
    // 指南组与当前项不受过滤影响。
    expect(guideLabels()).toEqual(["概览", "组件目录", "主题"]);
    expect(
      sidebar.querySelector('[data-role="gallery-sidenav-item"][aria-current="page"]')?.textContent,
    ).toBe("组件目录");
    expect(sidebar.querySelector('[data-role="gallery-sidebar-empty"]')).toBeNull();
    // 布局原语组也能命中。
    fireEvent.change(search, { target: { value: "page-layout" } });
    expect(entryNames()).toEqual(["PageLayout"]);
    // 一条都没命中：给一句提示，条目为零。
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(entryNames()).toEqual([]);
    expect(mustHave('[data-role="gallery-sidebar-empty"]', "空结果提示").textContent).toContain(
      "没有匹配",
    );
    // 清空：全部条目回来，提示消失。
    fireEvent.change(search, { target: { value: "" } });
    expect(entryNames()).toEqual(ALL_NAMES);
    expect(sidebar.querySelector('[data-role="gallery-sidebar-empty"]')).toBeNull();
  });

  test("顶栏的主题偏好走 ThemeClient.setTheme（偏好来自 theme.ts 的 THEME_PREFERENCES）", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryHomePage theme={theme} router={new FakeRouter(HOME_MATCH)} />);
    const topbar = mustHave('[data-role="gallery-topbar"]', "顶栏");
    fireEvent.click(within(topbar).getByRole("radio", { name: "暗" }));
    expect(calls.setTheme).toEqual(["dark"]);
    expect(within(topbar).getByRole("radio", { name: "暗" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(within(topbar).getByRole("radio", { name: "跟随系统" }));
    expect(calls.setTheme).toEqual(["dark", "system"]);
  });

  test("顶栏轻量：平台开关不在这里（只留在 /theming 的「外观」节），工具区只有主题偏好分段", () => {
    const { theme } = fakeTheme();
    render(<GalleryHomePage theme={theme} router={new FakeRouter(HOME_MATCH)} />);
    const topbar = mustHave('[data-role="gallery-topbar"]', "顶栏");
    // 顶栏没有开关（平台档的写入口只有主题页那一处）。
    expect(within(topbar).queryAllByRole("switch").length).toBe(0);
    // 工具区就一个分段控件：亮 / 暗 / 跟随系统 三档（紧凑尺寸，仍带无障碍名）。
    expect(
      within(topbar).getByRole("radiogroup", { name: "主题偏好（ThemeClient.setTheme）" }),
    ).toBeTruthy();
    expect(
      within(topbar)
        .getAllByRole("radio")
        .map((node) => node.textContent),
    ).toEqual(["亮", "暗", "跟随系统"]);
    expect(document.documentElement.getAttribute("data-platform")).toBeNull();
  });

  test("外壳里没有 theming 浮层（主题是 /theming 独立页）", () => {
    const { theme } = fakeTheme();
    render(<GalleryCatalogPage theme={theme} router={new FakeRouter(CATALOG_MATCH)} />);
    expect(document.querySelector('[data-role="gallery-theming"]')).toBeNull();
  });
});

describe("主题页（/theming）", () => {
  test("渲染三节（外观 / 字体 / token 覆盖层）与 TOC 锚，页面根是 gallery-theming", () => {
    const { theme } = fakeTheme();
    render(<GalleryThemingPage theme={theme} router={new FakeRouter(THEMING_MATCH)} />);
    const page = mustHave('[data-role="gallery-page"][data-page="theming"]', "主题页");
    // 页面根（不再是固定在右侧的浮层）。
    expect(page.querySelector('[data-role="gallery-theming"]')).toBeTruthy();
    const sections = [...page.querySelectorAll("section[id]")].map((node) => node.id);
    expect(sections).toEqual(["appearance", "typography", "tokens"]);
    expect(mustHave("#appearance h2", "外观节标题").textContent).toBe("外观");
    expect(mustHave("#typography h2", "字体节标题").textContent).toBe("字体");
    expect(mustHave("#tokens h2", "token 覆盖层标题").textContent).toBe("token 覆盖层");
    const anchors = [
      ...mustHave('[data-role="gallery-toc"]', "本页目录").querySelectorAll("a"),
    ].map((node) => node.getAttribute("href"));
    expect(anchors).toEqual(["#appearance", "#typography", "#tokens"]);
    // 主题投影的 DOM 读数与节一起在页面里。
    expect(page.querySelector('[data-role="gallery-theming-dom"]')?.textContent).toContain(
      "DOM 投影",
    );
  });

  test("外观节：主题偏好写 ThemeClient.setTheme 并同步顶栏；平台开关写 html[data-platform]", () => {
    onTestFinished(() => {
      setGalleryPlatform("browser");
    });
    const { theme, calls } = fakeTheme();
    render(<GalleryThemingPage theme={theme} router={new FakeRouter(THEMING_MATCH)} />);
    const appearance = mustHave("#appearance", "外观节");
    const topbar = mustHave('[data-role="gallery-topbar"]', "顶栏");
    fireEvent.click(within(appearance).getByRole("radio", { name: "暗" }));
    expect(calls.setTheme).toEqual(["dark"]);
    // 写完通知订阅者：外观节与顶栏显示同一份快照。
    expect(within(appearance).getByRole("radio", { name: "暗" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(within(topbar).getByRole("radio", { name: "暗" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(
      within(appearance).getByRole("switch", {
        name: "模拟 macOS 平台（html[data-platform=darwin]）",
      }),
    );
    expect(document.documentElement.getAttribute("data-platform")).toBe("darwin");
    expect(
      within(topbar).queryAllByRole("switch").length,
      "平台开关只在主题页这一处（顶栏不再有）",
    ).toBe(0);
    // 关掉就撤属性。
    fireEvent.click(
      within(appearance).getByRole("switch", {
        name: "模拟 macOS 平台（html[data-platform=darwin]）",
      }),
    );
    expect(document.documentElement.getAttribute("data-platform")).toBeNull();
  });

  test("token 覆盖层：目录来自 our theming（THEME_TOKENS）；浅 / 深必须成对；重置撤层", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryThemingPage theme={theme} router={new FakeRouter(THEMING_MATCH)} />);
    const panel = mustHave('[data-role="gallery-theming"]', "主题页根");
    // 目录 = our theming 的 token 表（不是上游 exportInspectTokens() 的 --dsw-* 目录）。
    expect(panel.querySelectorAll('[data-role="gallery-token-row"]').length).toBe(
      THEME_TOKENS.length,
    );
    expect(panel.querySelector('[data-token="--dsw-alias-bg-base"]')).toBeNull();
    const tokenName = "--zui-color-semantic-background-base";
    expect(panel.querySelector('[data-token="' + tokenName + '"]')).toBeTruthy();
    // 默认值来自 our theming 的浅 / 深值（语义颜色展开到色阶在该配色下的实际色值）。
    expect(panel.textContent).toContain("默认 浅：#ffffff ｜ 深：#151517");
    const lightInput = within(panel).getByLabelText(tokenName + " light");
    const darkInput = within(panel).getByLabelText(tokenName + " dark");
    fireEvent.change(lightInput, { target: { value: "#ffffff" } });
    // 浅 / 深必须成对：只填 light 不进覆盖层。
    expect(calls.overrides.length).toBe(0);
    fireEvent.change(darkInput, { target: { value: "#000000" } });
    expect(calls.overrides.length).toBe(1);
    expect(calls.overrides[0]?.source).toBe("ui-gallery");
    expect(calls.overrides[0]?.tokens[tokenName]).toEqual({
      light: "#ffffff",
      dark: "#000000",
    });
    // 覆盖层写的是 our 变量名（body inline style 覆盖主题规则）。
    expect(Object.keys(calls.overrides[0]?.tokens ?? {})).toEqual([tokenName]);
    fireEvent.click(within(panel).getByRole("button", { name: "重置覆盖层" }));
    expect(calls.disposed).toBe(1);
  });

  test("字体节：字号夹到 FONT_SIZE_SPECS 范围、字体走 setFontFamily", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryThemingPage theme={theme} router={new FakeRouter(THEMING_MATCH)} />);
    const panel = mustHave('[data-role="gallery-theming"]', "主题页根");
    fireEvent.change(within(panel).getByLabelText("text 字号"), { target: { value: "99" } });
    expect(calls.setFontSize[calls.setFontSize.length - 1]).toEqual(["text", 22]);
    fireEvent.change(within(panel).getByLabelText("code 字号"), { target: { value: "1" } });
    expect(calls.setFontSize[calls.setFontSize.length - 1]).toEqual(["code", 10]);
    fireEvent.change(within(panel).getByLabelText("text 字体"), {
      target: { value: "PingFang SC" },
    });
    expect(calls.setFontFamily[calls.setFontFamily.length - 1]).toEqual(["text", "PingFang SC"]);
  });
});

describe("交互件在各自详情页真能交互", () => {
  test("Menu：点开浮层列表", () => {
    const { theme } = fakeTheme();
    renderDetail("menu", theme);
    fireEvent.click(screen.getByRole("button", { name: "打开数据行菜单" }));
    expect(document.querySelector('[data-role="menu"]')).toBeTruthy();
  });

  test("Modal：打开模态框、取消关闭", () => {
    const { theme } = fakeTheme();
    renderDetail("modal", theme);
    fireEvent.click(screen.getByRole("button", { name: "打开模态框" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
  });

  test("Tabs：点「活动」切换视图", () => {
    const { theme } = fakeTheme();
    renderDetail("tabs", theme);
    const card = document.querySelector('[data-demo="Tabs"]');
    if (!(card instanceof HTMLElement)) throw new Error("缺 Tabs 卡片");
    const activityTab = within(card).getByRole("tab", { name: "活动" });
    fireEvent.click(activityTab);
    expect(activityTab.getAttribute("aria-selected")).toBe("true");
  });

  test("Switch：切换开关", () => {
    const { theme } = fakeTheme();
    renderDetail("switch", theme);
    const autoSave = screen.getByRole("switch", { name: "自动保存" });
    expect(autoSave.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(autoSave);
    expect(autoSave.getAttribute("aria-checked")).toBe("false");
  });

  test("ListRow：可展开的行能展开", () => {
    const { theme } = fakeTheme();
    renderDetail("list-row", theme);
    const card = document.querySelector('[data-demo="ListRow"]');
    if (!(card instanceof HTMLElement)) throw new Error("缺 ListRow 卡片");
    const row = within(card).getByRole("button", { name: /可展开的行/u });
    fireEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
  });

  test("Toolbar：按下回调", () => {
    const { theme } = fakeTheme();
    renderDetail("toolbar", theme);
    const card = document.querySelector('[data-demo="Toolbar"]');
    if (!(card instanceof HTMLElement)) throw new Error("缺 Toolbar 卡片");
    const [bold] = within(card).getAllByRole("button", { name: "加粗" });
    if (bold === undefined) throw new Error("缺加粗按钮");
    fireEvent.click(bold);
    expect(card.querySelector('[data-role="gallery-echo"]')?.textContent).toBe("按了 bold");
  });

  test("ToggleGroup：单选胶囊切换", () => {
    const { theme } = fakeTheme();
    renderDetail("toggle-group", theme);
    const card = document.querySelector('[data-demo="ToggleGroup"]');
    if (!(card instanceof HTMLElement)) throw new Error("缺 ToggleGroup 卡片");
    const [center] = within(card).getAllByRole("button", { name: "居中" });
    if (center === undefined) throw new Error("缺居中胶囊");
    fireEvent.click(center);
    expect(center.getAttribute("aria-pressed")).toBe("true");
  });

  test("Stepper：下一步切到下一段", () => {
    const { theme } = fakeTheme();
    renderDetail("stepper", theme);
    const card = document.querySelector('[data-demo="Stepper"]');
    if (!(card instanceof HTMLElement)) throw new Error("缺 Stepper 卡片");
    const [next] = within(card).getAllByRole("button", { name: "下一步" });
    if (next === undefined) throw new Error("缺下一步按钮");
    fireEvent.click(next);
    expect(within(card).getByText("核对订单后提交。")).toBeTruthy();
  });

  test("Drawer：打开抽屉、点完成关闭", () => {
    const { theme } = fakeTheme();
    renderDetail("drawer", theme);
    const card = document.querySelector('[data-demo="Drawer"]');
    if (!(card instanceof HTMLElement)) throw new Error("缺 Drawer 卡片");
    fireEvent.click(within(card).getByRole("button", { name: "筛选" }));
    expect(openOverlayOf("drawer")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "完成" }));
    expect(openOverlayOf("drawer")).toBeNull();
  });

  test("AlertDialog：删除确认与取消", () => {
    const { theme } = fakeTheme();
    renderDetail("alert-dialog", theme);
    const card = document.querySelector('[data-demo="AlertDialog"]');
    if (!(card instanceof HTMLElement)) throw new Error("缺 AlertDialog 卡片");
    fireEvent.click(within(card).getByRole("button", { name: "删除会话" }));
    expect(screen.getByRole("alertdialog", { name: "删除这个会话？" })).toBeTruthy();
    const cancel = openOverlayOf("alert-dialog")?.querySelector(
      '[data-role="alert-dialog-cancel"]',
    );
    if (!(cancel instanceof HTMLElement)) throw new Error("缺取消按钮");
    fireEvent.click(cancel);
    expect(openOverlayOf("alert-dialog")).toBeNull();
  });
});
