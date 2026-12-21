# 设置行重挂撞上游 `LlmError: configurable provider "<provider>" is already declared`

状态：未销账——`@Setting` 的行只在 `onInit` 读一次持久化值，运行期改设置要重启才生效。
位置：`packages/agent/dsh-setting` 的 `settingRow` 与上游 `LlmRuntime.registerConfigurableProviders()`（机制见[设置视图带装配层与密钥脱敏](../designs/20261122-设置视图带装配层与密钥脱敏.md)）。

## 现象

`@Setting` 的行在 `onInit` 读一次持久化值再 `mount`（`settingRow`）；运行期改设置只改文档与落盘、不重挂行。重挂这条路撞上游：`LlmRuntime.registerConfigurableProviders()` 的撤销句柄挂在插件自己的 effect 上，同一行重挂会在第二次 `apply` 撞 `LlmError: configurable provider "<provider>" is already declared`。

## 影响

用户改完配置要重启才生效；设置页的「保存」与「生效」之间没有可观察的反馈。

## 触发条件

1. 改 `settingRow` / `@Setting` 想让配置运行期生效，或把某条设置行卸载后重装。

## 销账条件

当上游 `registerConfigurableProviders()` 支持同一 provider 的安全重注册（撤销句柄可随行重挂复用）时销账：`settingRow` 改成监听文档变化重挂行。

## 不修的理由

等外部（上游）：撞的是上游 `LlmRuntime` 的 effect 句柄语义，本仓在 `settingRow` 里绕不过去，也不改上游。
