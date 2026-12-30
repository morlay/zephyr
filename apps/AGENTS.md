# apps/ —— 装配层

> 判断一个东西属不属于这层，只问一句：**它是「本部署装什么、装在哪、值给多少」，还是「怎么装」？**
> 前者 → 这里。后者 → 框架层（[`packages/zephyr/`](../packages/zephyr/AGENTS.md) 的启动器与装配内核）。

本层只有三样东西：**工作区配置、两份装配清单（宿主半 + 浏览器半）、部署值。** 生命周期（装配、重载、端口、退出码）与装配机制归启动器；
行的形状与默认值归各域包。`zephyr-custom` 从源码装配；`ui-gallery` 是预览 app（不装业务域，自带展示页 / 页面座位与路由行，住 `src/client/gallery/`）；`dsh` 是容器部署壳（装发布线上的包验发布线）。

## 三条红线

1. **只交清单，不管生命周期。** 宿主入口只导出 `providers`：不 `bootstrapApplication`、不 `listen`、不 `mount`；
   浏览器侧只许在入口调一次 `bootstrapClient`。同一份清单要被 dev / build / preview / desktop 四种形态复用。
2. **清单是值不是逻辑。** 没有业务分支（`if` / `switch`）、没有自造服务（`class` / `@Injectable`）、没有「按情况改清单」的函数；差异只经 `configure(实现类, patch)`、`without(...)`、`feature` 表达。只交清单的是 `zephyr-custom` 与两个 app 的清单文件（`src/zephyr.provide.ts` / `src/server.ts` / `src/client/client.provide.ts` / `src/client/app-boot.ts`）；`ui-gallery` 的展示页（`src/client/gallery/**`）是预览 app 自己的页面，可以有页面分支与座位类。改一行的位置就在改别人的激活顺序 —— 改动先说清「哪个清单、哪一段、为什么」。
3. **部署值只有一处。** 数据根 / 工作区根 / 模型来源由本层写进 `AppEnv`（行自己 inject 它取）；进程环境读点零处（`process.env` 在 `apps` 必须零命中），包内不读环境、不猜数据根、不做第二处路径拼接。档位这类「装配选择」（沙箱模式、批准策略）不是部署值：它有包自己的默认值（`workspace-write`），要换就 `provideXxx(configure(实现类, { mode }))`。

## 判据（可执行的那部分）

1. **不接过生命周期**：

```sh
rg -n 'bootstrapApplication\(' apps -g '*.ts' | grep -v __tests__   # 必须零命中（宿主侧只交清单；用例自建 app 不算）
rg -n 'bootstrapClient\(' apps -g '*.ts' | grep -v __tests__   # 恰好 2 处：两个 app 各 1 处（zephyr-custom 与 ui-gallery 的 src/client/app-boot.ts）
```

2. **无业务分支、无自造服务**：

```sh
rg -n '\bif \(|\bswitch \(' apps/zephyr-custom/src apps/ui-gallery/src/zephyr.provide.ts apps/ui-gallery/src/server.ts apps/ui-gallery/src/client/client.provide.ts apps/ui-gallery/src/client/app-boot.ts -g '*.ts' | grep -v __tests__   # 必须零命中（只交清单的 app 与两个 app 的清单文件；预览 app 的展示页 `src/client/gallery/**` 的页面分支不算）
rg -n '^class |@Injectable|implements ' apps -g '*.ts' | grep -v __tests__         # 必须零命中（ui-gallery 的座位是 `@Seat` 座位类、基类是 `abstract class`，不挂 `@Injectable`）
```

3. **部署值的读点唯一**：`rg -n 'process\.env' apps -g '*.ts'` 必须零命中 —— 部署值只经启动器传进来的 `options`（`dataDir` / `defaultWorkingDirectory` …）写进 `AppEnv`，行自己 inject 它取值；装配面不读环境变量、也不逐行传路径。档位这类「装配选择」用 `provideXxx(configure(...))` 表达，不进 `AppEnv`。
4. **清单：不撞名 + 两份都真的装得起来**：`pnpm exec vitest run apps`（两个 app 各跑一次：`zephyr-custom` 与最小预览 app `ui-gallery`——`vitest run <目录>` 的口径就是那个目录，别按文件数写死；少一个 = 那一半又没人装过）；判据分层与验证口径见[本层如何验证](./.agents/standards/HOW_TO_VERIFY.md)

   - `assembly-duplicates.spec.ts`（只算名字，不 boot）、`__tests__/page-skeleton.spec.ts`（只读 `src/client/index.html`）、`client/__tests__/client-boot.spec.dom.ts` 与 `__tests__/host-boot.spec.ts`（各 app 的清单入口——`appClientProviders()` / `customProvidersOf()` 与 `galleryClientProviders()` / `galleryProvidersOf()`——boot 两次：rows 全 started、能干净卸载；宿主半用端口 `0` 与本次 tmpdir）；
   - 清单级只判「装得起来 / `onInit` 全跑完 / 能干净卸载」，不判渲染与行内行为；**有牙的反证**：把 `bootstrap.ts` 的 `requiredTokensOf` 归一改回占位 token，两条立刻红在「`sidebarRightTabs` 未初始化：装配顺序错误」；
   - 预览 app 自己的展示页与清单顺序用例归 app（落点见[本层如何验证](./.agents/standards/HOW_TO_VERIFY.md)）：`client-providers.spec.ts`（清单 5 段与顺序）、`client-render.spec.dom.tsx`（真清单渲染出首页 showcase）、`gallery/__tests__/gallery-routes.spec.dom.tsx`（三页地址 ↔ 页面）、`gallery-page.spec.dom.tsx`（页面与外壳 / theming）、`examples-imports.spec.ts`（`__examples__` 口径）。

5. **能构建 + 风格**：`just custom build`（静态面 + 运行时闭包 + 入口产物）+ `just lint`。

清单顺序、依赖方在前、跨段理由有注释 —— 靠评审：逐段读，每段能说出「装的是谁的行、为什么排在这里」。

6. **发布线：容器里装的是不是刚发的**：`docker exec dsh-dsh-web-1 sh -c 'grep -h "\"version\"" /dsh/profiles/web/node_modules/@morlay/*/package.json'` 的四个版本必须全是 `ZEPHYR_VERSION`；同版本覆盖发布时版本号看不出内容差，再比内容 —— 两边聚合 `sha256` 相同 = 容器装的就是刚发的，不同 = `just dsh up` 重装（只重装包，不动会话库）：

```sh
PKG=dsh-session-mode-profile; VER=${ZEPHYR_VERSION:-0.2.4}; curl -s -o /tmp/p.tgz "http://127.0.0.1:7677/@morlay/$PKG/-/$PKG-$VER.tgz" && tar xzf /tmp/p.tgz -C /tmp
(cd /tmp/package && find . -type f | sort | xargs shasum -a 256 | shasum -a 256) && docker exec dsh-dsh-web-1 sh -c "cd /dsh/profiles/web/node_modules/@morlay/$PKG && find . -type f | sort | xargs sha256sum | sha256sum"
```

7. **`zephyr-custom` 的依赖与文件职责**：依赖只留应用自己用到的东西，三条都算 —— 源码 import 的包、以字符串引用的包（`remoteDescriptor("…")` 按包名解析）、打包链按应用依赖取的包（桌面闭包与壳里的 TS loader）；其余上游包由提供方声明，应用不重复写。装配清单的唯一 home 是 `src/zephyr.provide.ts`；`src/server.ts` 只交 `(mode) => 清单`；`src/client/client.provide.ts` 交浏览器半、`src/client/app-boot.ts` 里 `bootstrapClient` 只调一次；`zephyr.config.ts` 是唯一配置面。

## 记录

层记录在[本层记录树](./.agents/)：[装配层的边界原文](./.agents/designs/20261113-装配层.md)、[整装测试的判据分层](./.agents/designs/20261113-整装测试的判据分层.md)（判据落在哪一层）、[本层如何验证](./.agents/standards/HOW_TO_VERIFY.md)与[本层术语表](./.agents/GLOSSARY.md)（部署值 / 宿主装配面 / 补洞行 / 测试门禁 / 组装验证 / 判据下沉的定义处）；层根不放包级记录。设计目录见[本层设计目录](./.agents/CONTENTS.md)。
门面与用法：[示例工作区的门面](./zephyr-custom/README.md) · [预览 app 的门面](./ui-gallery/README.md) · [容器部署壳的门面](./dsh/README.md)。记录格式与 home 见[仓库根规则](../AGENTS.md)。
