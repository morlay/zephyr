# 跨包边界上的类型纪律

管本仓跨包 / 跨端边界上的类型写法：品牌 id、`any` / `unknown`、契约面的 `import type`、装配清单的类型级校验、
导出面的签名覆盖。不管运行期校验（归装配内核与各域服务）、上游类型定义本身（`vendor/**` 只读）、生成型 wire 类型。

关联：[包出口](../../zephyr/.agents/designs/20261113-包出口.md) · [如何写](../../zephyr/.agents/standards/HOW_TO_WRITE.md) · [如何验证](../../zephyr/.agents/standards/HOW_TO_VERIFY.md) ·
[记录格式](../../../../.agents/standards/RECORD_FORMAT.md)

## 面的划分

1. **品牌与铸点**：拥有 id 的类型身份与唯一铸点（同名工厂函数）；不拥有 id 的取值合法性与序列化格式。
2. **契约面**（`src/contract/**`）：拥有面形状、令牌身份、只吃 branded 的签名；不拥有上游实现细节与运行期解析。
3. **端点面**（`src/endpoint/**`）：拥有 wire 的线格式（id 在这里是 `string`）与远端方法名；不拥有域内 id 身份（解包后立刻铸）。
4. **装配清单类型**（`coverage.ts` / `provider.ts`）：拥有单值 `inject` 的覆盖检查与 `ConfigOf` 推导；不拥有 multi / optional 的覆盖。
5. **边界桥**（`bootstrap.ts` / `compat/from-cordis.ts` / rdb 行映射）：拥有三类外部形状的转换，双断言与 `as never` 的唯一合法住处；不拥有域语义。

## 必须

1. **品牌 id 只经工厂铸**：跨包 / 跨端边界的实体 id 用上游 `Branded<…>` / `BrandedNumber<…>`，只经同名工厂（`SessionId(raw)`），
   禁 `as XxxId`——两个都是 string 的 id 混用不会报错，品牌是唯一编译期防线。
2. **裸 `string` 只许三类**：wire 声明（生成口径）、`src/endpoint/**` 的线上字段、非实体字符串（路径 / 包名 / 事件名 / 服务名）。
3. **铸点只在入口三处**：wire 解包、DB 行读回、用户输入解析；域内不再出现裸 string。
4. **`any` 归零**：例外只留 mixin 构造签名（TS2545）、列引用擦除、覆盖检查里放弃判定的条件类型，每处 `oxlint-disable-next-line` + 一行理由。
5. **双断言 `as unknown as` 只在边界桥**：白名单住 `devpackages/devkit/src/audit/rules.ts`；生产与测试分开计数，只降不升。
6. **契约面取上游类型一律 `import type`**：值只许来自上游 `/types`、`/client`、`/endpoint` 子路径或无宿主依赖的纯值——
   契约面两端共用，一条上游包根值边就把宿主行拖进浏览器。
7. **导出面（contract / endpoint）不许 `unknown` / `any` 成员**：导出面的 `unknown` 把窄化责任推给每个消费方。
8. **导出面签名覆盖二选一**：上游是 `interface` 且全覆盖 → `class X implements Upstream`；只覆盖一部分，或上游是 cordis `Service` 类
   （`implements` 会 TS2720）→ `AssertCoveredStrict`，并在注释里写清是哪一种。

## 应当

1. **`ConfigOf` 只对有 `static Config` 或单参构造的实现有约束**（适配行的 patch 不收紧：`ConfigOf` 对适配行落 `unknown`，见[公开接口](../../zephyr/.agents/designs/20261104-zephyr-dsl.md)取舍 7）。
2. **清单校验的覆盖面写清**：`ProvidersCoverage` 只判单值 `inject`；multi / optional 由装配用例守，不假装编译期能判。
3. **`InjectionToken<T>` 的 `T` 写真实类型**：`InjectionToken<unknown>` 只在确实没有服务类型时用，并在注释里说明。

## 判据

1. 生产代码没有 `as <X>Id` / `as <X>Seq`：`rg -nE '\bas\s+[A-Z][A-Za-z0-9]*(Id|Seq)\b' packages apps -g '*.ts'` 去测试为 0。
2. `any` 只在白名单：`just lint` 的 `typescript/no-explicit-any`（白名单就地写理由）。
3. 导出面无 `unknown` / `any` 成员：`rg -n ': unknown|: any' packages/*/*/src/contract packages/*/*/src/endpoint` 为 0。
4. 双断言只在白名单文件：`just audit` 的双断言规则；白名单外为 0。
5. 契约面的覆盖：`AssertCoveredStrict` / `implements` 在契约文件里绿，改上游签名即红（`@ts-expect-error` 反例见 `assembly.spec.ts`）。
6. 适配行 `configure` 错 patch 不报：`configure(Adapter, { 拼错的字段 })` 编译期不报，配置错只在装配期由上游 schema 暴露（见[公开接口](../../zephyr/.agents/designs/20261104-zephyr-dsl.md)取舍 7）。
