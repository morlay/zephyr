# packages/agent —— 上游 harness 的核心依赖层

> 这一层是**上游整 harness 应用的依赖本体**：把上游那整套能力装起来、接成契约。
> 判断一个东西属不属于这里只问一句：**它在 `vendor/deepseek-harness/` 里有出处吗？**
> 有 → 这里。没有 → 不属于这里。

## 三条红线

**① 严禁直接扩展。** 这一层不新增能力：不加新方法、不加新字段、不加新事件、不加新契约成员。

要加东西时先回答：**上游有没有？** 没有就别加在这一层。

**② 这一层只是适配。** 允许的事只有三类：

```
形状转换   上游类型 → 契约形状（且必须无损）
接线       把上游的能力接到注入面 / 装配面上
名字对齐   让契约名、服务名、wire 名与上游一致（对齐，不是另取）
```

**③ 不改变上游的行为。** 不许「顺手优化」，不许在这里修上游的 bug，不许加超集语义。

```
可以：  上游没给 cwd，我们就不给
不可以：上游没给 cwd，在这里补一个默认值 —— 那改变了上游的行为
```

**上游有 bug 时**：要么包一层（并记债），要么等上游改。**不在这一层改。**

## 判据（可执行的那部分）

**① 出处**：这一层每个抽象类、每个对外契约，都要能指出它在 `vendor/deepseek-harness/` 里的出处。

```sh
rg -n 'abstract class \w+' packages/agent -g '*.ts'
# 逐个核：那个类名、那个方法名在上游有没有
```

指不出出处 → 它不属于这一层。

**② 依赖方向**：这一层只向下依赖（框架层的 `@morlay/zephyr` / `zephyr-app`），**层内互引只走各包的出口面**
（`/contract`、`/server`、`/endpoint`），不引上层（扩展层 / bundle 层 / 装配层）。面与面之间的合法组合由
`just audit` 的「面边界」判据（`FACE_EDGES` 矩阵）判：包根可到各面、`server` 可到包根与 `endpoint`、
`ui` / `client` / `compat` / `endpoint` 可到 `contract` 与 `endpoint`，其余组合红。

```sh
just audit   # 面边界
rg -n 'from "@morlay/(?:agent-ex|dsh-bundle|better-session|dsh-session-mode-profile|dsh-configurable-sandbox-profile|dsh-agent-use-profile)' packages/agent -g '*.ts'
# 必须零命中：能力层不引上层
```

**③ 行为不变**：这条靠评审，但有一个可查的记号 ——

```
这一层里每一处【上游没有的分支】（默认值、兜底、额外校验、跳过条件），
都必须在记录（designs / adrs / debts）里说出「为什么必须有」，并有一条用例钉住它。
写不出记录、也写不出用例的分支 = 它就是把行为改了。
```

**注意这是「记录 + 用例」，不是「注释」**：注释里写理由会漂，而漂了不会红
（见[仓库根规则](../../.agents/standards/how-to-write.md)的「注释与记录的分工」）。

## 记录

`adrs/` / `designs/` / `debts/` / `standards/` 在 [`./.agents/`](./.agents/)。
记录格式与 home 规则见[仓库根规则](../../AGENTS.md)，这里不重复。
