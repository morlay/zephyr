// 四页的座位：四个 `main` 键 + 四条地址（概览 / 组件目录 / 组件详情 / 主题）。
//
// 地址的声明只有座位这一份真源（`@PageRoute`）：`SlotSeat.onInit` 装配期把它登记给 `SlotRegistrar`，
// 路由行从登记表建地址表并按地址调 `selectPanel`。四页共用 `GalleryShell`（顶栏 + 侧栏 + 主内容 + TOC）。
//
// 四个 `main` 键：
// - `conversation`（root `path: ""`）：`/` 等价于「无全局面板」，路由行调 `selectPanel(null)`，`main` 渲染默认格
//   `conversation`（`Frame` 的 `entryKey: panelId ?? "conversation"`）——gallery 没有会话，`/` 不会被规范化走；
// - `gallery-components`：`/components`（全局面板，`selectPanel("gallery-components")`）；
// - `gallery-component`：`/components/{name}`（同一个 `main` 键换地址段，页面自己订阅 `Router` 重渲染）；
// - `gallery-theming`：`/theming`（全局面板，`selectPanel("gallery-theming")`）。
//
// 主题服务与路由面都用 `inject` 取（`@Injectable` 类的字段登记，`onInit` 之后是真实例）：渲染时读实例经 props
// 传给 React 组件，不自造全局。`inject(Router)` 会把路由行提前实例化——`provideRouter()` 清单末尾的收尾行
// （`PageRoutesSettled`）在四个座位都登记完之后按完整的表再驱动一次，深链因此不被半张表判成未匹配。
import { inject, type ProviderEntry } from "@morlay/zephyr";
import type { ReactNode } from "react";
import {
  PageRoute,
  Router,
  Seat,
  SlotSeat,
  ThemeClient,
  type SlotSeatProps,
} from "@morlay/zephyr-ui/contract";
import { MainSlot } from "@morlay/zephyr-ui/slots";
import { GalleryCatalogPage } from "./GalleryCatalogPage.tsx";
import { GalleryDetailPage } from "./GalleryDetailPage.tsx";
import { GalleryHomePage } from "./GalleryHomePage.tsx";
import { GalleryThemingPage } from "./GalleryThemingPage.tsx";

/** 概览页的 `main` 键（root：`/` 等价于无全局面板，`main` 渲染这一格）。 */
export const GALLERY_HOME_KEY = "conversation";

/** 组件目录页的 `main` 键。 */
export const GALLERY_CATALOG_KEY = "gallery-components";

/** 组件详情页的 `main` 键。 */
export const GALLERY_DETAIL_KEY = "gallery-component";

/** 主题页的 `main` 键。 */
export const GALLERY_THEMING_KEY = "gallery-theming";

/** 四页座位共用的两样东西：主题服务与路由行的对外面。 */
abstract class GallerySeatBase extends SlotSeat<typeof MainSlot> {
  protected readonly theme = inject(ThemeClient);

  protected readonly router = inject(Router);
}

/** 概览页座位：`conversation` 格 + root 地址（`/`，`selectPanel(null)`）。 */
@Seat(MainSlot, { entry: { entry: GALLERY_HOME_KEY } })
@PageRoute("")
export class GalleryHomeSeat extends GallerySeatBase {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return <GalleryHomePage theme={this.theme} router={this.router} />;
  }
}

/** 组件目录页座位：`gallery-components` 格 + `/components`。 */
@Seat(MainSlot, { entry: { entry: GALLERY_CATALOG_KEY } })
@PageRoute("/components")
export class GalleryCatalogSeat extends GallerySeatBase {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return <GalleryCatalogPage theme={this.theme} router={this.router} />;
  }
}

/** 组件详情页座位：`gallery-component` 格 + `/components/{name}`（宽松路由：未知 name 由页面给未找到）。 */
@Seat(MainSlot, { entry: { entry: GALLERY_DETAIL_KEY } })
@PageRoute("/components/{name}")
export class GalleryDetailSeat extends GallerySeatBase {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return <GalleryDetailPage theme={this.theme} router={this.router} />;
  }
}

/** 主题页座位：`gallery-theming` 格 + `/theming`。 */
@Seat(MainSlot, { entry: { entry: GALLERY_THEMING_KEY } })
@PageRoute("/theming")
export class GalleryThemingSeat extends GallerySeatBase {
  override renderSeat(_props: SlotSeatProps<typeof MainSlot>): ReactNode {
    return <GalleryThemingPage theme={this.theme} router={this.router} />;
  }
}

/**
 * 四页的座位（装配面按这一组装进清单：`...galleryPageSeats()`）。
 * @returns 四个座位类（概览 / 组件目录 / 组件详情 / 主题）。
 */
export function galleryPageSeats(): ProviderEntry[] {
  return [GalleryHomeSeat, GalleryCatalogSeat, GalleryDetailSeat, GalleryThemingSeat];
}
