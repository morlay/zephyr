// `@morlay/zephyr-ui/gallery`：组件陈列页（框架层的预览工具）。
//
// 装配面只要两样：座位类（`GalleryPageSeat`：坐 `main` 的 `conversation` 格）与页面组件本身。
// 主题服务（`ThemeClient`）由座位行 `inject` 后传给页面；app 的 client 清单只装这个座位。
// 组件清单（`galleryComponentNames`）与 token 目录（`exportInspectTokens`）都是自动收集的，不手写。
export { GalleryPage, type GalleryPageProps } from "./GalleryPage.tsx";
export { GalleryPageSeat } from "./GallerySeat.tsx";
export { galleryComponentNames, galleryLayoutNames } from "./gallery-components.ts";
export {
  GALLERY_OVERRIDE_SOURCE,
  GalleryThemingPanel,
  type GalleryThemingPanelProps,
} from "./theming/GalleryThemingPanel.tsx";
