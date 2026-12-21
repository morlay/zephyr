# 页面存储与 origin 解耦要等 `zephyr-app` 立设计

状态：未销账——桌面页面存储的 origin 仍绑页面端口；把 shim 换到主进程后端要先在 `zephyr-app` 立设计。
位置：`packages/zephyr-desktop/zephyr-desktop-bundle/src/page-port.ts`（粘住端口）与 `packages/zephyr-desktop/zephyr-desktop-shell/src/storage-backend.ts`（`desktopStorageBackend`，`./storage-backend` 出口）；页面侧的 `installStorageShim` 在 `zephyr-app` 与装配层清单里。

## 现象

桌面形态的页面存储以页面 origin（`http://127.0.0.1:<端口>`）为身份；本层用「粘住上次端口」把 origin 尽量稳住，端口被外部进程占着时（冲突那一次）origin 会变、页面存储另起一份。彻底解耦要走「页面 shim 换后端」：把 `installStorageShim` 的 IndexedDB 换成 `desktopStorageBackend()`（形状本来就是「同步内存 + 异步落盘」）。

## 影响

1. 页面端口被占那一次：用户看到空页面存储（主题 / 本地状态丢一次）；`--port` 显式值本身也改 origin。
2. 页面 shim 换后端这一步做不了：页面半在 `zephyr-app` 与 apps，不在桌面层写域；只在本层加后端只会多一份没人接的实现。

## 触发条件

1. 桌面形态下页面端口被外部进程占着（冲突那一次 origin 变）；
2. 有人要求「桌面页面存储与端口解耦」。

## 销账条件

当 `zephyr-app` 立了「页面存储与稳定 origin」的设计（或明确不做），桌面层按它接上 `desktopStorageBackend()` 或把「origin 绑端口」写成已知限制时销账。

## 不修的理由

等别的域：`installStorageShim` 与页面启动路径在 `zephyr-app` 与 apps；本层只有后端实现（`./storage-backend` 出口）与粘住端口的机制。先动本层等于把「怎么选后端」的决策放进消费侧的包。
