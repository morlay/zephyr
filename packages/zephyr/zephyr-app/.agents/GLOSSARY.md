# zephyr-app（运行时与装配面）

框架层的运行时：宿主与浏览器双态的装配行、契约投影与 wire 载体；不含任何域，不含开发态（vite / 联邦 / 页面兜底在 `zephyr-dev`）。各域按它声明 REST 契约（消费）。
上下文边界见仓库根 [定义权地图](../../../../.agents/GLOSSARY-MAP.md)。

## 术语

### 页面兜底

**页面兜底**：
服务端对页面地址回页面骨架的那条路：例外前缀与文件形态（末段带 `.`）之外，GET / HEAD 一律回 `index.html`（dev 注入入口与 HMR，并下发浏览器 cookie）。见[页面兜底与例外前缀](./designs/20261222-页面兜底与例外前缀.md)。
_避免使用_：页面前缀、页面注册口

**例外前缀**：
不走页面兜底的地址段：`/api`、`/_zephyr`，按段相等判（`/apix` 不算 `/api` 下）；dev 另有 vite 的 URL 空间 `/@`（对外写法是 `/_zephyr/@…`）。例外前缀仍由资产投递（`/_zephyr/@modules/*` 的联邦产物、vite 的 `/@`），投不到就 404。**不**算例外前缀、各自单列的两处：`/.well-known/`（204 空应答）与仓库路径（`/packages`、`/vendor`、`/apps`、`/devpackages`、`/node_modules`，404）。

### api-group

**api-group**（`@ApiGroup`）：一个 REST API 契约集合的基路径单位，`group` 与 `version` 显式写在装饰器上，路径是 `/api/{group}/{version}`。与 remote 组（`@RemoteGroup` 的 `<ns>/<method>`）是两套声明面，靠基路径隔离，见[设计](./designs/20261217-api-group与openapi.md)。
_避免使用_：api 组、api 分组、路由组

**api 契约**：`@ApiGroup` 装饰的抽象类，方法上的 `@ApiRoute` 声明 operation；实现类 `extends` 它并由 `ApiRouter.attach` 挂进路由表。与 remote 契约（`@RemoteGroup` 的类）不是一回事。

**出站发送器**：由 operation 的 callbacks 或 api-group 的 webhooks 声明产生的发送函数——一次 fetch、请求体按 input schema 校验、响应按 output schema 校验。callbacks 的目标地址由载体按 expression 从这次请求解析，webhooks 的目标由调用方给。

**openapi 文档**：一个 api-group 的 OpenAPI 3.1 文档，运行时由该组已挂载的契约现算，经 `GET /api/{group}/{version}/openapi.json` 提供。
