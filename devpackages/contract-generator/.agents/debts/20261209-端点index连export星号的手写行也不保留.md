# 端点 index 连 `export *` 的手写行也不保留

状态：**已销账**——两端 index 现在同一套规则：`_internal/index.ts` 有就转出，`handwrittenIndexExports` 那一整条「从旧 `index.ts` 里捞」的路已删除；四个散落的手写契约 + 两个散落的手写端点已搬进 `_internal/`
位置：`devpackages/contract-generator/src/generate.ts` 的两处 `renderIndex` 调用 · `src/render.ts` 的 `renderIndex`
关联：[契约面 index 的内联转出会丢](./20261207-契约面index的内联转出会丢.md)（同一族，但这一条丢的是更粗的形态）

## 为什么销账：原修法方向被否掉了

原来的两条修法都是「**从旧 `index.ts` 里捞手写转出**」：先抽一个 `handwrittenIndexExports` + 「只留文件真存在的」共用函数给两端用，
或者让 `renderIndex` 遇到归不了类的 `export` 行就告警。用户否掉了这个方向，因为它把**上一版产物当事实源**：

```
手写物要么住 `_internal/`，要么它就不该在出口上。
生成器只回答一个问题：这一面有没有 `_internal/index.ts`——答案在目录里，不在文本里。
```

于是两端都变成同一行判据（`hasInternalIndex(repoRoot, layerDir, face)`），`handwrittenIndexExports` 删除，
契约面保留的只有它自己的两样东西：`_internal/` 与 G11 补全行（`carrierExportLinesOf`）。端点面没有 G11 那一层。

## 搬进 `_internal/` 的六个文件（各带一行「为什么它不能生成」）

```
packages/agent/dsh-command/src/contract/_internal/command-contribution.ts   本仓自造的贡献形状（上游没有这个类型）
packages/agent/dsh-command/src/contract/_internal/command.decorator.ts      登记机制（装饰器返回子类、装配期登记）
packages/agent/dsh-command/src/contract/_internal/command-entry.ts          纯类型转出；等 typeReexports 支持按说明符分组后接管
packages/agent/dsh-command/src/endpoint/_internal/command-line.ts           命令行拼装/拆分规则（上游没有对应函数）
packages/agent/dsh-workspace/src/contract/_internal/workspace-id.ts         手写品牌（上游铸造器在宿主包根上）
packages/agent/dsh-workspace/src/endpoint/_internal/workspace-controller.ts 浏览器侧令牌（显式注册名 `workspaces`）
```

后两个端点文件是**顺手补回来的债**：它们在 `b209c4b6` 那次重生成 `endpoint/index.ts` 时就已从出口上消失，
`WorkspaceController` 的丢失让下游涨了 27 条 lint（TS2305 ×3 / TS2345 ×8 / TS2554 ×3 / TS7006 ×3 / TS1064 ×10），
搬进 `_internal/` 后全部消失（312 → 285）。

## 验收（本轮实测）

```
名字集（`contract` 面，HEAD → 工作树）：命令 15/15、工作区 13/13，丢失 0、新增 0
just lint ：312 → 285（−27 全是 WorkspaceController 回来），@generated 内 5 不变（TS2305 ×3 + TS2724 ×2）
```

## 原来的实证（留着当历史）

`src/endpoint/index.ts` 转出 4 个手写端点（`tool-results` / `file-references` / `session-reference-resolver` / `session-status`），
生成器只产 2 个。同一个缺口也是 `dsh-agent` / `dsh-session` / `dsh-skill` / `dsh-auth` 端点 index 一直出现在 `--write` 差异清单里的原因。
