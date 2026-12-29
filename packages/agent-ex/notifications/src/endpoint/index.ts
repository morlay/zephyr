// notifications 的**契约面**（`@morlay/notifications/endpoint`）：REST 契约（`@ApiGroup`）+ 两端共用的形状与业务错误。
//
// 与包根的分界：包根是宿主端口与默认实现；这里只放两端都要读的声明，浏览器半因此不必引包根。
// 形状（`notifications-shapes`）与业务错误（`notifications-errors`）都在这面内，宿主实现与浏览器半走同一个出口。
export * from "./notifications-errors.ts";
export * from "./notifications-shapes.ts";
export * from "./notifications.endpoint.ts";
