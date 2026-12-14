# 决定：开 `./client` 出口，并收起 `./reference` 面

状态：已采纳——`exports` 的 `.` 与 `./client` 同指 `src/client/index.ts`；没有 `./reference` 出口，引用解析纯函数随浏览器面一起出。
背景：`just lint packages/zephyr` 报两条 —— `src/client/index.ts` 存在却没开 `./client`（`face-needs-export`），包根 `src/index.ts` 跨面转出 `./client/reference.ts`（`cross-face-reexport`）。老 [ADR-本包是内联库，不是装配行](./20261001-暂时内联而不是装配行.md) 把「没有 `./client`」写成了内联的前提，那条前提与现行装载判据不符：出口名只决定联邦地址里用哪份产物，行列身份由清单字段给。

**决定**

1. `exports` 开 `./client` → `./src/client/index.ts`，与 `.` 同一份文件：`src/client/index.ts` **不是纯实现面**——它就是本包的浏览器门面（`.` 指向它；包外 3 个包 `dsh-conversation` / `session-rdb` / `session-mode` 共 11 个文件经 `@morlay/zephyr-ui` 取控件与类型），所以按 lint 的要求开口，不写「纯实现面」的豁免理由。
2. 删 `src/index.ts` 与 `./reference`：那个文件**只有**两条跨面转出（`findReferences` / `parseReferenceToken` 两个值与 `Reference` / `ReferenceSpan` 两个类型），包外零消费者；实现留在 `src/client/reference.ts`，不另抄一份、也不留空壳文件。

**考虑过的选项**

| 选项                                     | 否掉的理由                                                                                                                                                                                    | 同形先例                                                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 不开 `./client`，按「纯实现面」写理由    | `face-needs-export` 只读 `exports` 的键、没有理由通道（`devpackages/devkit/src/lint/zephyr-faces.ts:350-385`），写理由也是永久红；而且这个面确实不是纯实现面：它是 `.` 的指向，包外消费者一片 | 无（`@morlay/zephyr-app` 是反面：它把 `.` 与 `./ui` 都开着，`packages/zephyr/zephyr-app/package.json:12-22`） |
| 把引用解析挪进共享面，保住 `./reference` | 零消费者却先拆一层：`src/client/reference.ts` 被浏览器面同用，挪进 `contract` 会让共享面变成实现面                                                                                            | 无                                                                                                            |
| 保留包根转出，另加豁免                   | 「跨面 re-export 不许」是红线，豁免等于把它降级成注释                                                                                                                                         | 无                                                                                                            |

**后果**

- `.` 与 `./client` 同源：`just build` 会打两份产物（`dist/index.mjs` 与 `dist/client.mjs`，同一份源码）；`publishConfig.exports` 是写回产物，由 `just build` 生成，不手改。
- 引用解析现在只有浏览器面一个出口：host 侧真要用 `findReferences` 时，正确做法是把纯函数挪进共享面（`contract`）再按面开口，**不许**在包根转出。
- 联邦打包对本包的包级引用仍按 `index`（`packages/zephyr/zephyr-dev/src/federation/bundle.ts:528-538`：出口名只由 loader 给的 `clientRows` 决定），开 `./client` 不改变本包被内联的方式。
- 判据：`just lint packages/zephyr/zephyr-ui` 不再报 `face-needs-export` / `cross-face-reexport` 这两条。
