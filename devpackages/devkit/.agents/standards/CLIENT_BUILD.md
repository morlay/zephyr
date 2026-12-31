# client 半的构建规则

bundle 包的浏览器半（`dsh` 读字节的那份 CJS 工厂）怎么声明、外置什么、内联什么。规范原文只在这里；
名单的家是 `src/build/client-modules.ts`（打包与判据读同一份），判据挂 [审计判据](./AUDIT_RULES.md) 的逐包「client 半」。

## 1. `dsh.client` 声明与固定文件成对

1. **清单写 `dsh.client`**（`platform: "web"` / `inject`：装进浏览器上下文的上游 client 行清单 / 可选 `external`），
   包里就得有浏览器半的固定文件 `src/dsh-bundle.client.ts`（或 `.tsx`）；反过来文件在就得声明。
2. **成对是硬约束**：只写清单没有文件，dsh 会按清单去找一条不存在的 client 行；只有文件没有 `dsh.client`，
   dsh 不认这条 client 行。判据：`just audit` 的逐包「client 半」（实现在 `src/audit/client-half.ts`）。

## 2. CJS 工厂产物

1. **发布态 `./client` 是一份 CJS 工厂**：`__ModuleLoader__.load({ id, factory: (require) => … })` 的单文件，
   自包含、无相对 chunk（模块表的 `require` 只认包名键）；有类型声明时带 `types`。
2. **`./client` 只进发布态清单**（`publishConfig.exports`）：开发态出口指源码，顶层 `exports` 不列它。
3. **client 半是浏览器产物**：`platform: "browser"`；node 内置不能 external（浏览器 `require` 必然失败），
   走资产插件的替身。同一份入口另出 ESM 库形态（`bundleClientLibrary`）供 vite / node 的 resolver 消费。
4. **转译器注入的 helper 内联进产物**（`__decorate(…)`），产物不 `require` 它。
5. **`.css.ts` 与图标包的插件两条 client 半链都挂**：`bundleClientFactory`（CJS 工厂）与 `bundleClientLibrary`
   （ESM 库）的插件表必须含 `vanillaCssPlugins({ name })` 与 `iconInlinePlugin({ root })`——与 host 链
   （`compile.ts` 的 `hostBuildOptions`）、dev / 联邦链（`serve-vite.ts` / `federation/bundle.ts`）同源。
   漏挂的表现：容器 boot 报 «Styles were unable to be assigned to a file»（`.css.ts` 留成未编译的运行时
   `style()` / `recipe()` 调用）、`client.cjs` 内联整包 `lucide-react`（十几 MB）。判据：`client-transform-plugins.spec.ts`。

## 3. 模块表的外置与内联：只信显式名单

1. **外置名单 = `CLIENT_BASELINE` + 清单 `dsh.client.external` + 调用方追加**；没点名的一律内联（含我们自己的 `@morlay/*`）。
2. **`external` 写精确 specifier**：通配与正则元字符不是「点名」；点名 baseline 已有的键是死声明；
   点名契约层（命中 `INLINE_SAFE`）的包也没用——它没有模块表条目，判据一律内联。
   判据：`just audit` 的逐包「client 半」。
3. **契约层内联（`INLINE_SAFE`）**：纯函数 / 线格式包没有跨插件共享的运行时身份；名单与上游 client 构建的
   `INLINE_SAFE` 逐项对照（`client-inline-safe.spec.ts`——上游换名单时那条红是信号）。
4. **样式与源码子路径内联**：`*.css` / `.css?inline` 由样式插件解析并内联，不进模块表；
   `<包>/src/...` 同样内联（与联邦构建「`src/*` 不外置」同一规则）；`@deepseek-ai/cordis/src/*` 例外——
   折回包名外置（cordis 的根出口覆盖 `src/*` 的全部符号，模块表答得上那个包名）。
5. **ESM 库形态不做这套判定**：裸说明符一律外置，依赖交给消费方的 resolver。

## 4. baseline 子路径

1. **模块表按精确键解析**：baseline 键的子路径（`@deepseek-ai/dsh-client-ui-slots/client` 这类）既不能被模块表应答，
   内联又会造出第二份实例——所以**子路径单列为 baseline 条目**（`CLIENT_BASELINE` 里既有包根也有 `/client` 三行）。
2. **没列进 baseline 的子路径在构建期报错**（`platformSubpathOf`），要求从那个 baseline 键的包根导入该符号。
3. **baseline 与上游 `PLATFORM_MODULES` 逐项一致**（shell 种进冻结模块表的键）：加一条要同时改上游那一侧的对齐。

## 5. 依赖分档与资产出口

1. **依赖分两档**：baseline（平台种好，不必声明、不能点名）与 `dsh.client.external`（消费方点名的模块表行）。
   清单不写「所有 `@deepseek-ai/*` 都外置」这类兜底——那会把 `/remote`、`/display` 这种子路径送进模块表，
   浏览器 `require` 不到、整行加载失败。
2. **`@oxc-project/runtime` 一律不声明**：它是转译器注入的 helper，声明了就得跟着 rolldown 的 oxc 版本线走，
   装到严格 `node_modules` 里反而解析不到。唯一例外是 `@morlay/dsh-oxc-node`（TS 运行时入口，必须同版本线）。
   判据：`just audit` 的逐包「client 半」。
3. **资产一并内联**：图片 / 字体 / `?raw` 在 client 工厂里内联成字符串或 `data:`（单文件没有放资产的位置）；
   `ASSET_MIME` 是扩展名 → mime 的唯一表（内联与独立文件的响应头同源）。

## 判据

1. `just audit` 的逐包「client 半」：成对、不声明注入运行时、`external` 显式（三条）。
2. 打包形态与内联判定：`client-externals.spec.ts`、`client-inline-safe.spec.ts`、`client-minify.spec.ts`、
   `client-transform-plugins.spec.ts`（`.css.ts` 编译与图标内联，含 happy-dom 执行工厂）。
