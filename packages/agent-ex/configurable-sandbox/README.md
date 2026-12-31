# @morlay/configurable-sandbox

可配置沙箱：替换官方进程沙箱（`ctx.sandbox`）与文件围栏（`ctx.fs`），在官方语义之上叠加额外的可写根、只读根与拒绝项。规则来自 `<AppEnv.dataDir>/sandbox.toml`，启动时读一次。

## 安装

1. `pnpm add @morlay/configurable-sandbox`。
2. 装配里要有 `AppEnv`：配置文件的目录与 `cwd` 的缺省都从它取。

## 快速上手

```ts
import { bootstrapApplication } from "@morlay/zephyr";
import { provideConfigurableSandbox } from "@morlay/configurable-sandbox";

await bootstrapApplication({ providers: [...provideConfigurableSandbox()] });
```

首次启动时本包在数据目录写一份默认 `sandbox.toml`：条目已按本机的 `HOME` / `XDG_*` 落成具体路径。改完要**重启**才生效（没有配置页，也没有热重载）。
替换是**两个令牌一起换**：装配面同时剔掉官方两个实现（`without(SandboxDefault)` + `without(FsSandbox)`）——只剔一个时另一个令牌仍由官方兑现，规则在那一侧没有生效点。

## 配置

规则一行一条，注释用 `#`：

```toml
access = [
  "rw {{ env.XDG_CACHE_HOME }}", # 追加可写根（具体路径，不收 glob）
  "r- {{ env.XDG_CONFIG_HOME }}", # 只读：读放行、写拒绝
  "-- **/*.pem", # 拒绝：读与写都拒
]
runnerCommand = [] # 可选；空数组 = 按平台自带链选
```

- **`access`** _string[]_：规则条目，前缀 `rw` / `r-` / `--`；缺省 `[]`。
- **`runnerCommand`** _string[]_：沙箱 runner 的命令；缺省 `[]`（按平台选）。
- **`runnerFailureSignatures`** _string[]_：runner 失败的特征串；缺省 `[]`。
- **`probeTimeoutMs`** _number_：探测超时；缺省 `5000`。
- **`cwd`** _string_：工作目录；缺省 `AppEnv.defaultWorkingDirectory`（新会话的起始目录）。
- **`diffBasisMaxBytes`** _number_：diff 基准上限；缺省 `10 MiB`。
- **`hostPid`** _boolean_：`true` 时 bwrap 子进程去掉 `--unshare-pid`、留在调用方 PID namespace（`read-only` 与 `workspace-write` 均生效；同 UID 宿主进程可见且可发信号）；缺省 `false`。

写坏一份 toml 不会让宿主起不来：整份按「没有规则」处理并 `warn` 一条点名（文件路径 + 坏在哪）。

## 出口

- **`.`** _包根_：契约（`SandboxRules` / `SandboxFile`）、两个替换实现、纯逻辑（规则 / 方言 / 包含判定 / 策略文本）与 `provideConfigurableSandbox`。
- **`./contract`**：两份进程内端口，消费方与测试从这里取。

## 兼容性与要求

1. 本包只有宿主半：没有浏览器面要装。
2. `ctx.fs` 侧各平台语义一致；子进程侧按平台能力降级，装配期与运行期 `warn` 点名：macOS 上 `r-` / `--` 完整表达（含 glob）；bwrap 用只读挂载表达 `r-`、用 tmpfs / `/dev/null` 掩蔽 `--` 的字面路径（含字符/块设备节点），glob 形式与掩蔽不了的路径跳过并点名；Landlock 与 Windows ACL 表达不了子路径规则。`/dev` 下的路径按设备意图（例外清单 `/dev/shm` / `/dev/mqueue` / `/dev/hugepages` 按普通目录；`/dev/fd` / `/dev/stdin` / `/dev/stdout` / `/dev/stderr` / `/dev/core` 不解链且在 bwrap 跳过点名）：bwrap 的 `rw` 用 `--dev-bind-try`、`r-` 因 `--ro-bind-try` 强制带 `MS_NODEV` 无法让设备只读可用而跳过点名、`--` 优先于同路径或子路径的 `rw` / `r-` 并以 `--ro-bind /dev/null` 掩蔽设备节点；Landlock 的设备 `rw` 照旧 `--rw`（被 `r-` / `--` 覆盖时不追加）；Seatbelt 与 Windows 不按设备意图处理。
3. Windows 的 `rw` 额外授权未接官方预授权能力，只告警。
4. 上游版本：`node -p "require('./package.json').engines.dsh"` 给出的范围必须满足。

## 链接

- 维护者看[扩展层规则](../AGENTS.md)；规则语义、平台降级与替换形态在[本包记录树](./.agents/)。
- 许可：[MIT](../../../LICENSE)。
