// 判据：陈列页渲染得起来、组件清单确实是自动收集的（每件都有卡片）、交互件能交互、
// theming 面板的每次写入都走 `ThemeClient`（不直接改 body 的深色属性）。
import { fireEvent, render, screen, within } from "@testing-library/react";
import type {
  ThemeDefinition,
  ThemeSnapshot,
  ThemeTokenInspection,
  ThemeTokenOverrides,
  ThemePreference,
  FontRole,
} from "@deepseek-ai/dsh-client-ui-theme/client";
import { ThemeClient } from "@morlay/zephyr-ui/contract";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { GalleryPage } from "../GalleryPage.tsx";
import { galleryComponentNames, galleryLayoutNames } from "../gallery-components.ts";

/** 假主题服务返回的 token 目录（两条：一条要成对、一条单值即可）。 */
const INSPECT_TOKENS: readonly ThemeTokenInspection[] = [
  {
    name: "--dsw-alias-bg-base",
    description: "Application base background.",
    valueType: "CSS color",
    requiresLightAndDark: true,
    cssVariable: "--dsw-alias-bg-base",
  },
  {
    name: "--dsw-alias-test-single",
    description: "Scheme-invariant token.",
    valueType: "CSS value",
    requiresLightAndDark: false,
    cssVariable: "--dsw-alias-test-single",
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

describe("陈列页", () => {
  test("自动收集的每件组件都有陈列卡（没有「未陈列」区）", () => {
    const { theme } = fakeTheme();
    render(<GalleryPage theme={theme} />);
    const names = galleryComponentNames();
    expect(names.length).toBeGreaterThanOrEqual(20);
    for (const name of names) {
      expect(
        document.querySelector(`[data-role="gallery-demo"][data-demo="${name}"]`),
        `缺 ${name} 的陈列卡`,
      ).toBeTruthy();
    }
    expect(document.querySelector('[data-section="uncovered"]')).toBeNull();
    for (const name of [...galleryLayoutNames(), "PageLayout"]) {
      expect(
        document.querySelector(`[data-role="gallery-demo"][data-demo="${name}"]`),
        `缺 ${name} 的陈列卡`,
      ).toBeTruthy();
    }
  });

  test("主题工具栏走 ThemeClient.setTheme（偏好来自上游 THEME_PREFERENCES）", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryPage theme={theme} />);
    fireEvent.click(screen.getByRole("radio", { name: "暗" }));
    expect(calls.setTheme).toEqual(["dark"]);
    expect(screen.getByRole("radio", { name: "暗" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "跟随系统" }));
    expect(calls.setTheme).toEqual(["dark", "system"]);
  });

  test("交互件真的能交互：Menu 打开、Modal 开关、Tabs 切换、Switch 切换、ListRow 展开", () => {
    const { theme } = fakeTheme();
    render(<GalleryPage theme={theme} />);
    const menuCard = document.querySelector('[data-demo="Menu"]');
    if (!(menuCard instanceof HTMLElement)) throw new Error("缺 Menu 卡片");
    fireEvent.click(within(menuCard).getByRole("button", { name: "打开数据行菜单" }));
    expect(document.querySelector('[data-role="menu"]')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "打开模态框" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));

    const tabsCard = document.querySelector('[data-demo="Tabs"]');
    if (!(tabsCard instanceof HTMLElement)) throw new Error("缺 Tabs 卡片");
    const activityTab = within(tabsCard).getByRole("tab", { name: "活动" });
    fireEvent.click(activityTab);
    expect(activityTab.getAttribute("aria-selected")).toBe("true");

    const autoSave = screen.getByRole("switch", { name: "自动保存" });
    expect(autoSave.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(autoSave);
    expect(autoSave.getAttribute("aria-checked")).toBe("false");

    const rowCard = document.querySelector('[data-demo="ListRow"]');
    if (!(rowCard instanceof HTMLElement)) throw new Error("缺 ListRow 卡片");
    const row = within(rowCard).getByRole("button", { name: /可展开的行/u });
    fireEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
  });

  test("theming 面板：token 目录来自 exportInspectTokens；requiresLightAndDark 必须成对；重置撤层", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryPage theme={theme} />);
    const panel = document.querySelector('[data-role="gallery-theming"]');
    if (!(panel instanceof HTMLElement)) throw new Error("缺 theming 面板");
    expect(panel.querySelectorAll('[data-role="gallery-token-row"]').length).toBe(
      INSPECT_TOKENS.length,
    );
    const lightInput = within(panel).getByLabelText("--dsw-alias-bg-base light");
    const darkInput = within(panel).getByLabelText("--dsw-alias-bg-base dark");
    fireEvent.change(lightInput, { target: { value: "#ffffff" } });
    // requiresLightAndDark 为 true：只填 light 不进覆盖层
    expect(calls.overrides.length).toBe(0);
    fireEvent.change(darkInput, { target: { value: "#000000" } });
    expect(calls.overrides.length).toBe(1);
    expect(calls.overrides[0]?.source).toBe("ui-gallery");
    expect(calls.overrides[0]?.tokens["--dsw-alias-bg-base"]).toEqual({
      light: "#ffffff",
      dark: "#000000",
    });
    // 单值 token（requiresLightAndDark=false）：只填一侧也用同值补另一侧
    fireEvent.change(within(panel).getByLabelText("--dsw-alias-test-single light"), {
      target: { value: "red" },
    });
    const latest = calls.overrides[calls.overrides.length - 1];
    expect(latest?.tokens["--dsw-alias-test-single"]).toEqual({ light: "red", dark: "red" });
    fireEvent.click(within(panel).getByRole("button", { name: "重置覆盖层" }));
    expect(calls.disposed).toBe(1);
  });

  test("批 5 的交互件也能交互：Toolbar 回调、ToggleGroup 切换、Stepper 下一步、Drawer / AlertDialog 开关", () => {
    const { theme } = fakeTheme();
    render(<GalleryPage theme={theme} />);

    const toolbarCard = document.querySelector('[data-demo="Toolbar"]');
    if (!(toolbarCard instanceof HTMLElement)) throw new Error("缺 Toolbar 卡片");
    // 横排与竖排各有一颗「加粗」：点横排那一颗。
    const [bold] = within(toolbarCard).getAllByRole("button", { name: "加粗" });
    if (bold === undefined) throw new Error("缺加粗按钮");
    fireEvent.click(bold);
    expect(toolbarCard.querySelector('[data-role="gallery-echo"]')?.textContent).toBe("按了 bold");

    const toggleGroupCard = document.querySelector('[data-demo="ToggleGroup"]');
    if (!(toggleGroupCard instanceof HTMLElement)) throw new Error("缺 ToggleGroup 卡片");
    // 单选的「居中」是第一个（多选 / 禁用 / 竖排各还有一颗）。
    const [center] = within(toggleGroupCard).getAllByRole("button", { name: "居中" });
    if (center === undefined) throw new Error("缺居中胶囊");
    fireEvent.click(center);
    expect(center.getAttribute("aria-pressed")).toBe("true");

    const stepperCard = document.querySelector('[data-demo="Stepper"]');
    if (!(stepperCard instanceof HTMLElement)) throw new Error("缺 Stepper 卡片");
    const [next] = within(stepperCard).getAllByRole("button", { name: "下一步" });
    if (next === undefined) throw new Error("缺下一步按钮");
    fireEvent.click(next);
    expect(within(stepperCard).getByText("核对订单后提交。")).toBeTruthy();

    const drawerCard = document.querySelector('[data-demo="Drawer"]');
    if (!(drawerCard instanceof HTMLElement)) throw new Error("缺 Drawer 卡片");
    fireEvent.click(within(drawerCard).getByRole("button", { name: "筛选" }));
    expect(document.querySelector('[data-role="drawer"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "完成" }));
    expect(document.querySelector('[data-role="drawer"]')).toBeNull();

    const alertCard = document.querySelector('[data-demo="AlertDialog"]');
    if (!(alertCard instanceof HTMLElement)) throw new Error("缺 AlertDialog 卡片");
    fireEvent.click(within(alertCard).getByRole("button", { name: "删除会话" }));
    expect(screen.getByRole("alertdialog", { name: "删除这个会话？" })).toBeTruthy();
    const cancel = document.querySelector('[data-role="alert-dialog-cancel"]');
    if (!(cancel instanceof HTMLElement)) throw new Error("缺取消按钮");
    fireEvent.click(cancel);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("theming 面板：字号夹到 FONT_SIZE_SPECS 范围、字体走 setFontFamily、折叠可收起", () => {
    const { theme, calls } = fakeTheme();
    render(<GalleryPage theme={theme} />);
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
