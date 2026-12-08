# `dsh-typert-protocol` 的包根转出表与 `types.ts` 对不上

状态：**已知未销账**——上游 `.d.ts` 与 `.ts` 不一致，vendor 只读改不了
范围：`packages/zephyr/zephyr-app/src/contract/` 里 3 条 import（`Principal` / `TypertResourceKind` / `RemoteAccessResource`）
非目标：`Typert*Registry` 那 5 条（已解：包根排最后，走 `/types`）
关联：[契约生成器](../../../../../devpackages/contract-generator/src/generate.ts) 的 `subpathOfType`（入口排序与验证）

## 一、现象

```
Principal / TypertResourceKind   在 types.ts 与 types.d.ts 里**都有**，index.ts 的 export 块里也列着
                                 但 TS 解析到包根仍报 no exported member（TS2724）
RemoteAccessResource             **只有 types.d.ts 有**，types.ts 里没有（TS2305）
```

## 二、判据：以 `.ts` 为准，不捞 `.d.ts`

`moduleResolution: nodenext` + 该包 `exports["."]` 指向 `./src/index.ts` ⇒ **TS 读的就是 `.ts`**。
实测：给 `RemoteAccessResource` 写 `from "…/dsh-typert-protocol"` 时 TS 报 TS2305（只有 `.d.ts` 有它），
`skipLibCheck` 不改变这一点——**`.d.ts` 救不了任何东西**，它是上游构建留下的副本。

所以 `.ts` 里没有的名字就是「上游没给」，处置是让该成员退回 `Parameters/ReturnType` 形态，
**不是**去 `.d.ts` 里捞（那会造出编译得过、运行期没有的类型）。

## 三、什么时候该重开

1. 上游修好包根的转出表（`.d.ts` 与 `.ts` 同步、`types.ts` 补齐 `RemoteAccessResource`）；
2. 或本仓接受「契约投影直连上游」的豁免口径（A1），把这 3 条改成直连 `…/types` 之外的入口。
