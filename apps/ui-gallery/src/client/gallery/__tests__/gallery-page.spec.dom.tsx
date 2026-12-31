// 判据（按页面断言）：
// - 组件目录 `/components` 覆盖全部自动收集的组件（barrel 清单 × `__examples__` 的 glob，未陈列区为空、地址段唯一）；
// - 首页 `/` 只放场景 showcase（不放全部组件的状态矩阵），每个场景给指向组件入口的链接；
// - 详情 `/components/{name}` 渲染该组件的示例、跟着地址重渲染；未知 name 给未找到 + 回目录入口；
// - 外壳三页共用（导航 + theming 面板），交互件在各自详情页真能交互。
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Router, ThemeClient, type RouterMatch } from "@morlay/zephyr-ui/contract";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { GalleryCatalogPage } from "../GalleryCatalogPage.tsx";
import { GalleryDetailPage } from "../GalleryDetailPage.tsx";
import { GalleryHomePage } from "../GalleryHomePage.tsx";
import {
  UNCOVERED_GROUP,
  galleryCatalog,
  galleryComponentNames,
  galleryEntryOfSlug,
  galleryLayoutNames,
  gallerySlugOf,
} from "../catalog.ts";
import { GALLERY_SHOWCASES } from "../showcases/index.ts";
import { THEME_TOKENS } from "@morlay/zephyr-ui/theme";
import type {
  FontRole,
  ThemeDefinition,
  ThemePreference,
  ThemeSnapshot,
  ThemeTokenInspection,
  ThemeTokenOverrides,
} from "../theme.ts";

/** 假主题服务返回的上游 token 目录（面板不再用它 —— 目录来自 our theming 的 `THEME_TOKENS`）。 */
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

/** 一个最小 `ThemeClient` 替身（继承契约类，不注册服务）：记调用并把状态推进。 */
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

/** 一个最小 `Router` 替身：给定匹配结果，`push` / `replace` 记下来，`use` 模拟地址变化。 */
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

/** 首页的匹配结果（root：`path: ""`、`conversation` 键）。 */
const HOME_MATCH: RouterMatch = { route: { path: "", key: "conversation" }, params: {} };

/** 组件目录的匹配结果（`/components`）。 */
const CATALOG_MATCH: RouterMatch = {
  route: { path: "/components", key: "gallery-components" },
  params: {},
};

/**
 * 组件详情的匹配结果（`/components/{name}`）。
 * @param name - 地址段（kebab）。
 * @returns 匹配结果。
 */
function detailMatchOf(name: string): RouterMatch {
  return { route: { path: "/components/{name}", key: "gallery-component" }, params: { name } };
}

/**
 * 渲染一件组件的详情页（状态矩阵）。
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
 * 找「还开着」的浮层：关闭态有两种实现（从 DOM 卸载，或留 DOM 但带 `hidden` / `data-closed`），
 * 断言按「开着的那一个」写，两种实现都判得准。
 * @param role - 浮层的 `data-role`（`drawer` / `alert-dialog`）。
 * @returns 开着的那个元素，或 `null`。
 */
function openOverlayOf(role: string): Element | null {
  return document.querySelector(`[data-role="${role}"]:not([hidden]):not([data-closed])`);
}

/** 自动清单里的全部组件名（组件 barrel + 布局 barrel，后者已含 PageLayout）。 */
const ALL_NAMES: readonly string[] = [...galleryComponentNames(), ...galleryLayoutNames()];

describe("组件目录（/components）", () => {
  test("覆盖全部自动收集的组件、地址段唯一、没有「未陈列」区", () => {
    const { theme } = fakeTheme();
    render(<GalleryCatalogPage theme={theme} router={new FakeRouter(CATALOG_MATCH)} />);
    expect(document.querySelector('[data-role="gallery-page"][data-page="catalog"]')).toBeTruthy();
    expect(galleryComponentNames().length).toBeGreaterThanOrEqual(20);
    for (const name of ALL_NAMES) {
      const node = document.querySelector(
        `[data-role="gallery-catalog-entry"][data-component="${name}"]`,
      );
      expect(node, `目录缺 ${name} 的入口`).toBeTruthy();
      expect(node?.getAttribute("data-slug"), `${name} 的地址段`).toBe(gallerySlugOf(name));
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
    // 地址段两两不同，且反向查得回同一个组件。
    const slugs = galleryCatalog().entries.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const entry of galleryCatalog().entries) {
      expect(galleryEntryOfSlug(entry.slug)?.name, `反向查 ${entry.slug}`).toBe(entry.name);
    }
  });

  test("点入口走 Router.push('/components/<kebab>')", () => {
    const { theme } = fakeTheme();
    const router = new FakeRouter(CATALOG_MATCH);
    render(<GalleryCatalogPage theme={theme} router={router} />);
    const entry = document.querySelector(
      '[data-role="gallery-catalog-entry"][data-component="ToggleGroup"]',
    );
    if (!(entry instanceof HTMLElement)) throw new Error("缺 ToggleGroup 的入口");
    fireEvent.click(within(entry).getByRole("button", { name: "ToggleGroup" }));
    expect(router.pushed).toEqual(["/components/toggle-group"]);
  });
});

describe("组件详情（/components/{name}）", () => {
  test("渲染该组件的状态矩阵（标题、面包屑与示例卡）", () => {
    const { theme } = fakeTheme();
    renderDetail("button", theme);
    expect(document.querySelector('[data-role="gallery-page"][data-page="detail"]')).toBeTruthy();
    expect(document.querySelector('[data-role="gallery-demo"][data-demo="Button"]')).toBeTruthy();
    expect(document.querySelector('[data-role="page-title"]')?.textContent).toBe("Button");
    expect(document.querySelector('[data-role="gallery-breadcrumb"]')?.textContent).toContain(
      "Button",
    );
    // 详情页只有这一件的示例（不是整份矩阵）。
    expect(document.querySelectorAll('[data-role="gallery-demo"]').length).toBe(1);
  });

  test("换地址段时跟着 `Router` 变化重渲染（不是只在挂载时读一次参数）", () => {
    const { theme } = fakeTheme();
    const router = renderDetail("button", theme);
    act(() => {
      router.use(detailMatchOf("toggle-group"));
    });
    expect(
      document.querySelector('[data-role="gallery-demo"][data-demo="ToggleGroup"]'),
    ).toBeTruthy();
    expect(document.querySelector('[data-role="page-title"]')?.textContent).toBe("ToggleGroup");
  });

  test("自动清单里每件组件都有 example（详情页映射覆盖全部）", () => {
    const { examples, entries } = galleryCatalog();
    for (const name of ALL_NAMES) {
      expect(examples.has(name), `缺 ${name} 的 example`).toBe(true);
    }
    expect(entries.length).toBe(ALL_NAMES.length);
  });

  test("未知 name：给未找到与回目录入口（地址不改、点按钮 push 到目录）", () => {
    const { theme } = fakeTheme();
    const router = renderDetail("nope", theme);
    expect(document.querySelector('[data-role="gallery-not-found"]')).toBeTruthy();
    expect(document.querySelector('[data-role="page-title"]')?.textContent).toBe("未找到组件");
    expect(document.querySelector('[data-role="gallery-demo"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "回到组件目录" }));
    expect(router.pushed).toEqual(["/components"]);
    expect(router.replaced, "宽松路由不改地址").toEqual([]);
  });
});

describe("首页（/）的场景 showcase", () => {
  test("渲染全部场景，且不再渲染全部组件的状态矩阵", () => {
    const { theme } = fakeTheme();
    render(<GalleryHomePage theme={theme} router={new FakeRouter(HOME_MATCH)} />);
    expect(document.querySelector('[data-role="gallery-page"][data-page="home"]')).toBeTruthy();
    const showcases = [...document.querySelectorAll('[data-role="gallery-showcase"]')];
    expect(showcases.length).toBe(GALLERY_SHOWCASES.length);
    expect(showcases.length).toBeGreaterThanOrEqual(3);
    expect(
      document.querySelectorAll('[data-role="gallery-demo"]').length,
      "首页只放场景，不放组件状态矩阵",
    ).toBe(0);
  });

  test("每个场景给相关组件入口，点它走 Router.push('/components/<kebab>')", () => {
    const { theme } = fakeTheme();
    const router = new FakeRouter(HOME_MATCH);
    render(<GalleryHomePage theme={theme} router={router} />);
    const links = [...document.querySelectorAll('[data-role="gallery-showcase-link"]')];
    expect(links.length).toBeGreaterThanOrEqual(GALLERY_SHOWCASES.length);
    // 清单里的名字都必须是自动清单里的组件（否则首页画出的入口点不开）。
    for (const showcase of GALLERY_SHOWCASES) {
      expect(showcase.components.length, `${showcase.id} 没有相关组件入口`).toBeGreaterThan(0);
      for (const name of showcase.components) {
        expect(ALL_NAMES.includes(name), `${showcase.id} 的相关组件 ${name} 不在自动清单里`).toBe(
          true,
        );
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

describe("外壳（三页共用）", () => {
  test("导航：点「组件目录」/「首页」走 Router.push", () => {
    const { theme } = fakeTheme();
    const router = new FakeRouter(HOME_MATCH);
    render(<GalleryHomePage theme={theme} router={router} />);
    expect(document.querySelector('[data-role="gallery-nav"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "组件目录" }));
    fireEvent.click(screen.getByRole("button", { name: "首页" }));
    expect(router.pushed).toEqual(["/components", "/"]);
  });

  test("theming 面板三页都在（目录页也有）", () => {
    const { theme } = fakeTheme();
    render(<GalleryCatalogPage theme={theme} router={new FakeRouter(CATALOG_MATCH)} />);
    expect(document.querySelector('[data-role="gallery-theming"]')).toBeTruthy();
  });

  test("主题工具栏走 ThemeClient.setTheme（偏好来自 theme.ts 的 THEME_PREFERENCES）", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryHomePage theme={theme} router={new FakeRouter(HOME_MATCH)} />);
    fireEvent.click(screen.getByRole("radio", { name: "暗" }));
    expect(calls.setTheme).toEqual(["dark"]);
    expect(screen.getByRole("radio", { name: "暗" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "跟随系统" }));
    expect(calls.setTheme).toEqual(["dark", "system"]);
  });

  test("theming 面板：token 目录来自 our theming（THEME_TOKENS）；浅 / 深必须成对；重置撤层", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryHomePage theme={theme} router={new FakeRouter(HOME_MATCH)} />);
    const panel = document.querySelector('[data-role="gallery-theming"]');
    if (!(panel instanceof HTMLElement)) throw new Error("缺 theming 面板");
    // 目录 = our theming 的 token 表（不是上游 `exportInspectTokens()` 的 `--dsw-*` 目录）。
    expect(panel.querySelectorAll('[data-role="gallery-token-row"]').length).toBe(
      THEME_TOKENS.length,
    );
    expect(panel.querySelector('[data-token="--dsw-alias-bg-base"]')).toBeNull();
    const tokenName = "--zui-color-semantic-background-base";
    expect(panel.querySelector(`[data-token="${tokenName}"]`)).toBeTruthy();
    // 默认值来自 our theming 的浅 / 深值（语义颜色展开到色阶在该配色下的实际色值）。
    expect(panel.textContent).toContain("默认 浅：#ffffff ｜ 深：#151517");
    const lightInput = within(panel).getByLabelText(`${tokenName} light`);
    const darkInput = within(panel).getByLabelText(`${tokenName} dark`);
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

  test("theming 面板：字号夹到 FONT_SIZE_SPECS 范围、字体走 setFontFamily、折叠可收起", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryHomePage theme={theme} router={new FakeRouter(HOME_MATCH)} />);
    const panel = document.querySelector('[data-role="gallery-theming"]');
    if (!(panel instanceof HTMLElement)) throw new Error("缺 theming 面板");
    fireEvent.change(within(panel).getByLabelText("text 字号"), { target: { value: "99" } });
    expect(calls.setFontSize[calls.setFontSize.length - 1]).toEqual(["text", 22]);
    fireEvent.change(within(panel).getByLabelText("code 字号"), { target: { value: "1" } });
    expect(calls.setFontSize[calls.setFontSize.length - 1]).toEqual(["code", 10]);
    fireEvent.change(within(panel).getByLabelText("text 字体"), {
      target: { value: "PingFang SC" },
    });
    expect(calls.setFontFamily[calls.setFontFamily.length - 1]).toEqual(["text", "PingFang SC"]);
    fireEvent.click(within(panel).getByRole("button", { name: "收起" }));
    expect(document.querySelector('[data-role="gallery-theming"]')?.getAttribute("data-open")).toBe(
      "false",
    );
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
