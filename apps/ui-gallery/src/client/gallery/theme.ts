// gallery 的平台开关 + 主题投影的 DOM 读数 + 主题契约的类型别名与两张运行期表。
//
// 为什么 app 不直接依赖上游 `@deepseek-ai/dsh-client-ui-theme`：gallery 从 `zephyr-ui` 搬进预览 app 之后，
// app 的依赖面只有 `@morlay/*`（最小装配，不引上游包）。类型从 `ThemeClient` 契约的签名推导（零运行期依赖）；
// 两张运行期表（字号角色 / 字号范围、主题偏好档）原来读上游 `theme-settings.ts`，现在摊在这一份里：
// 角色集由主题快照 `fontSizes` 的键守（theming 面板与用例断言两张表同键），值只能人工跟上游。
import type { ThemeClient } from "@morlay/zephyr-ui/contract";

/** 主题快照（契约 `ThemeClient.getTheme()` 的返回类型）。 */
export type ThemeSnapshot = ReturnType<ThemeClient["getTheme"]>;

/** token 覆盖层的值（契约 `ThemeClient.overrideTokens()` 的第二参）。 */
export type ThemeTokenOverrides = Parameters<ThemeClient["overrideTokens"]>[1];

/** token 目录里的一项（契约 `ThemeClient.exportInspectTokens()` 的成员）。 */
export type ThemeTokenInspection = ReturnType<ThemeClient["exportInspectTokens"]>[number];

/** 主题定义（契约 `ThemeClient.register()` 的参数）。 */
export type ThemeDefinition = Parameters<ThemeClient["register"]>[0];

/** 字号角色（契约 `ThemeClient.setFontSize()` 的角色参数）。 */
export type FontRole = Parameters<ThemeClient["setFontSize"]>[0];

/** 主题偏好档（亮 / 暗 / 跟随系统）。 */
export const THEME_PREFERENCES = ["light", "dark", "system"] as const;

/** 主题偏好档的取值类型。 */
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/** 字号角色的清单（顺序即 theming 面板里的行序）。 */
export const FONT_ROLES: readonly FontRole[] = ["text", "code", "terminal"];

/** 一个字号角色的可接受范围（整数 px）与默认值。 */
export interface FontSizeSpec {
  readonly min: number;
  readonly max: number;
  readonly default: number;
}

/** 字号角色 → 范围与默认值（与上游 `theme-settings.ts` 的 `FONT_SIZE_SPECS` 同值）。 */
export const FONT_SIZE_SPECS: Readonly<Record<FontRole, FontSizeSpec>> = {
  text: { min: 10, max: 22, default: 14 },
  code: { min: 10, max: 16, default: 11 },
  terminal: { min: 10, max: 20, default: 13 },
};

/** 陈列页可切换的平台档。 */
export type GalleryPlatform = "browser" | "darwin";

/** `html[data-platform]` 的取值（上游 token 样式表按它切 darwin 覆盖层）。 */
const DARWIN = "darwin";

/**
 * 把平台档写到 document 上（`browser` 去掉属性）。
 * @param platform - 浏览器档或 darwin 档。
 */
export function applyGalleryPlatform(platform: GalleryPlatform): void {
  const html = document.documentElement;
  if (platform === DARWIN) html.setAttribute("data-platform", DARWIN);
  else html.removeAttribute("data-platform");
}

/** 当前平台档（`html[data-platform]` 的唯一真源：顶栏与主题页的开关共用这一份）。 */
let platformState: GalleryPlatform = "browser";

/** 平台档的订阅者（开关换了就通知，顶栏与主题页两处同步）。 */
const platformListeners = new Set<() => void>();

/**
 * 读当前平台档。
 * @returns 平台档。
 */
export function galleryPlatform(): GalleryPlatform {
  return platformState;
}

/**
 * 写平台档：投影到 document 并通知订阅者（两处开关同步、刷新后回 `browser`）。
 * @param platform - 浏览器档或 darwin 档。
 */
export function setGalleryPlatform(platform: GalleryPlatform): void {
  platformState = platform;
  applyGalleryPlatform(platform);
  for (const listener of platformListeners) listener();
}

/**
 * 订阅平台档的变化。
 * @param listener - 变化时被调用。
 * @returns 取消订阅。
 */
export function subscribeGalleryPlatform(listener: () => void): () => void {
  platformListeners.add(listener);
  return () => {
    platformListeners.delete(listener);
  };
}

/** 主题快照的订阅者（`ThemeClient` 没有变更通知口：写入方在写完之后调 {@link notifyThemeChanged}）。 */
const themeListeners = new Set<() => void>();

/**
 * 通知全部订阅者「主题刚被写过」：订阅方各自重读一次 `theme.getTheme()`。
 * 顶栏的偏好控件与主题页的控件因此显示同一份快照。
 */
export function notifyThemeChanged(): void {
  for (const listener of themeListeners) listener();
}

/**
 * 订阅主题快照的变更通知。
 * @param listener - 变化时被调用。
 * @returns 取消订阅。
 */
export function subscribeThemeChanged(listener: () => void): () => void {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

/**
 * 主题投影的两个 DOM 属性读数（核对 ThemePresenter 真的把主题写到了 document 上）。
 * @returns 一行摘要。
 */
export function domSummaryOf(): string {
  const body = document.body;
  return `body[data-ds-dark-theme]=${String(body.hasAttribute("data-ds-dark-theme"))} · html[color-scheme]="${document.documentElement.style.colorScheme}"`;
}
