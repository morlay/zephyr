# 宿主边界与 Remote 端点形状

状态：目标设计（2026-12-09）。范围：`src/contract/**`、`src/server/**`、`src/endpoint/**`。

## 为什么

本包是上游会话持久化的**替换实现**（同一个令牌），同时又加了行级能力与管理面。边界要写清：
哪些面直接复用上游、哪些是我们加的、wire 上长什么样。

## 复用的面

| 面 | 用法 |
| --- | --- |
| `SessionPersistence`（handle 模型） | 直接实现这个令牌，不另立落盘契约 |
| `SessionEvents`（created / event / flush / disposed） | 订阅上游事件，本包不定义同名事件 |
| `@morlay/zephyr-rdb` | 表定义、方言 SQL、迁移与结构对齐 |
| 上游 Remote 网关 | 端点注册与分派；本包只声明组与方法 |

## 端点形状

```mermaid
flowchart LR
  C[浏览器] -->|POST /api/sessionAdmin/<方法>| G[Remote 网关]
  G --> E[本包端点行]
  E --> H[宿主行：管理面 / 控制面]
  H --> D[(会话库)]
  H -->|zip 以 base64| C
```

「名字即动作」：一个组 `sessionAdmin`，动作由方法名决定，不再带 `action` 字段。

## 决定

| 议题 | 决定 |
| --- | --- |
| 落盘契约 | 实现上游 `SessionPersistence`，不另立契约 |
| 与官方 jsonl 的关系 | 同一令牌的**替换实现**，装配面二选一 |
| 行级能力 | 同一实例再实现 `SessionRdbStore` + `asRdbStore()` 探测；探测失败给指名错误 |
| 事件 | 订阅上游 `SessionEvents` |
| wire 形态 | 只有 remote；二进制（zip）以 base64 双向走 JSON |
| 错误 | 走 `RemoteResultWire` 的 `error.code`，客户端按码分派，不解析文案 |
| 默认值 | 配置默认值归 `zephyr-rdb`；后端身份默认值归本包（写死） |

## 判据

1. 同一令牌只有本包一个提供者（装配重复注册即抛）。
2. 端点可经 `/api/sessionAdmin/<方法>` 调通；未注册的端点 404。
3. 行级能力探测失败时错误指名，不返回 `undefined`。