// 陈列页的平台开关 + 主题投影的 DOM 读数。
//
// 主题亮暗不走这里：`ThemeClient.setTheme` 写偏好，`ThemePresenter`（布局行）在 `theme/change` 时投影到
// `body[data-ds-dark-theme]` 与 `html.style.colorScheme`。陈列页只**读**这两个属性来核对投影是否生效。
//
// 平台属性 `html[data-platform='darwin']` 没有对应的服务面（它是 `design-platform.css` 的 darwin 覆盖层开关），
// 所以这一处由陈列页自己写。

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

/**
 * 主题投影的两个 DOM 属性读数（核对 ThemePresenter 真的把主题写到了 document 上）。
 * @returns 一行摘要。
 */
export function domSummaryOf(): string {
  const body = document.body;
  return `body[data-ds-dark-theme]=${String(body.hasAttribute("data-ds-dark-theme"))} · html[color-scheme]="${document.documentElement.style.colorScheme}"`;
}
