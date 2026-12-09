# 应用侧 client 装配

只做**装配**：框架链 + 业务链 + 上游 UI 行。视图与服务都在业务包里，应用不定义 UI。

## 文件

| 文件                                       | 负责什么                                                                                      |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| [`app-boot.ts`](./app-boot.ts)             | 入口：引样式后 `bootstrapClient({ providers: appClientProviders() })`；装配与挂载都在框架里。 |
| [`client.provide.ts`](./client.provide.ts) | 清单（`appClientProviders()`）：框架链一次装全，其余按域追加各包的入口。                      |
| [`index.html`](./index.html)               | 页面：vite 的 root 是本目录，HTML 里引 `./app-boot.ts`。                                       |

## 约定

- **按包入口组合**：每个域的 UI 行由那个包的 `provideXxxUi()` 自己组合，本目录不手拼一包内的多个 provide。
- **顺序不是手写的硬约束**：`bootstrapApplication` 按 `inject` 声明做拓扑排序，清单里的位置只是同层基准。
