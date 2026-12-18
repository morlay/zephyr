# @morlay/zephyr

类型安全的 cordis 适配层：类式依赖注入（`@Injectable` / `inject` / `EventEmitter`）、把上游 cordis 插件兑成 Provider（`fromCordis`），
再用**清单**装配（`provide` / `configure` / `without`）。运行期语义归 `@deepseek-ai/cordis`，本包只表达装配并加类型约束。

## 安装

```sh
pnpm add @morlay/zephyr @deepseek-ai/cordis
```

## 快速上手

```ts
import { bootstrapApplication, inject, Injectable, provide } from "@morlay/zephyr";

@Injectable()
abstract class Greeter {
  abstract greet(): string;
}
@Injectable()
class GreeterDefault extends Greeter {
  greet() {
    return "hi";
  }
}
@Injectable()
class Consumer {
  readonly greeter = inject(Greeter); // 令牌是契约，不是实现类
}

const app = await bootstrapApplication({ providers: provide([GreeterDefault, Consumer])() });
await app.dispose();
```

## 配置

1. **`configure(实现类, 补丁)`**：按实现类定位条目，对象逐键深合并、数组整体替换；`provide` 的第二个参数放域默认值，调用方传的 feature 排在后面，因此能覆盖默认值。
2. **`without(实现类)`**：把条目从清单里剔除；被剔除的条目在编译期仍算「提供过」。
3. **`bootstrapApplication({ providers, timeoutMs?, ctx? })`**：给了 `ctx` 就装在宿主树上，只补自己拥有的行。
4. **清单只收 Provider**：裸 cordis 插件先用 `fromCordis()` 包成 Provider；没有 `imports`、没有 Module 容器。

## 对外入口

1. **`.`**：令牌与注入（`@Injectable` / `inject` / `inject.all` / `inject.optional`）、清单（`provide` / `configure` / `without`）、`bootstrapApplication` / `App` / `mountRow` / `ScopedRows`、`EventEmitter`、`Logger` / `Debugger`。
2. **`./compat`**：`fromCordis` 与适配行的类型。写适配行时用依赖表 `fromCordis(契约, 上游, { deps })` 声明交给上游的依赖（令牌 / `inject.optional(令牌)` / `derivedDep(令牌, 取法)` / 值，带点名字照字面写）；纯装上游的行不写 `onInit`（基类默认就是 `await this.mount(ctx)`），要传 config 或表表达不了的值（运行期才拿得到的）才 `override onInit`，用 `mount(ctx, config, deps)` 那三参。
3. **`./testing`**：`describe` / `test` / `expect`，以及读 `@RemoteGroup` 声明的解析与比对。

## 兼容性与要求

1. `@deepseek-ai/cordis` 是 peer：容器、fiber、`effect`、waterfall 都由它给，本包不改其语义。
2. `vitest` 是 peer：只有 `./testing` 用到。
3. 宿主版本按清单的 `engines.dsh` 判定。

## 深入

- 公开接口、不变量与取舍：[zephyr 的公开接口](./.agents/designs/20261104-zephyr-dsl.md)

维护者看[框架层的 `AGENTS.md`](../AGENTS.md)。
