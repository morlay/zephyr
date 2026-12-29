# 生成器的判断模型

生成器的规则按「凭什么下一个判断」分维度，不按特例列清单：**缺一个维度，错就会重复出现**——每次的误判路径都很自然，结论谁都会抄，误判路径抄不了。
实现与机制（投影入口、写盘闸、关面声明）见[契约投影与关面](../designs/20261210-契约投影与关面.md)；迁移的验收口径见[迁移验收](./CONTRACT_MIGRATION.md)。

## 判存在 ≠ 判声明

判据落在**声明语法**上，不落在字符串出现上。误判路径：用 `includes("RemoteResult")` 判「承载者已转出」，被 `RemoteResultWire` 命中；用「文件里出现过这个名字」判，把 `Promise` / `AbortSignal` 解析成某个 `@morlay/*/contract`。
判据：`declaresExportOf` 认 `export (declare)? (default)? (interface|type|class|enum) X` 与 `export { … X … }`。

## 三档证据：入口直接声明 > 具名转出链 > `export *` 通配

三者强度不同，不许用一个布尔值表示。判据：`subpathOfType` 分两轮——先只认「入口自己声明了它」，再认转出链；`export *` 只在**验证**时算已导出（无法证伪），在**找谁转出了它**时不算（通配对谁都成立）。

## 一个函数不能同时干「验证」与「搜索」

两处要的证据强度相反：验证要宽松（不误伤合法的 `export *`），搜索要严格（宽松会让每个候选都成立，于是挑到第一个、挑错人）。判据：`viaWildcard` 是 `declaresExportOf` 的显式参数；一个函数只担一个角色。

## 表是「import 表」还是「声明表」，语义不同

`typeOriginsOf` 记的是上游源码里 import 过谁，不是谁声明了它；名字在包内本地声明时，它既不在表里、也不会被 import，产物就带裸名字（TS2304）。判据：表里没有时，先在本包内用 `subpathOfType` 找（`/types`、`/client`、`src/*`…），再退到承载者出口；两条都拿不到，该成员退回索引访问形态。

## 面级转出只有一个 home

`index.ts` 的转出顺序是 `_internal/` → `events.<短名>.ts` → 其余契约，顺序有语义（先看到「我们有自定义的」，再看到上游的事件面，最后是契约类）。理由：手写物只从 `_internal/index.ts` 进这一面的出口，别的文件不参与「谁转出了什么」的推断。跨包补全不做——承载者的出口不替别的包补名字，消费方直连上游。

## 一个名字一个 home：手写自声明接管同名品牌

`_internal/` 已经声明了某个品牌名（类型或值）时，`*.brand.ts` 不再从上游转出它。判据是「`_internal/` 声明了什么」（`declaresExportOf`），不是配置表——手写文件改名或新增，生成器自动跟上。
理由：同一个出口两个同名导出，要么 TS2308（两份类型 / 两份值），要么值遮蔽类型（TS2749：消费方写 `callId: ToolCallId` 得到「指的是一个值」）。`ToolCallId` 是第一个真撞上的名字（契约面既要类型、又要 `isToolCallId` / `ToolCallId(字符串)`）。生成物里留一行接管注释，谁接管可审计。

## 源码就是答案，不重建类型

签名照抄上游原文，不用 `Parameters<>` / `ReturnType<>` 包装（包装会把类型谓词压成 boolean）；上游私有类型（只声明不导出）让该成员退回索引访问，不内联定义；上游的防御式写法（`keyof SlotMap & string`）改规则范围，不改类型。
理由：每次「让它能编译」的内联或简化都要手写一遍上游类型，上游一变就失配，而那种失配编译期不报。

## 读不到的类型：退回索引访问，不丢签名、不内联

退回索引访问的三类原因：一是 cordis 的 `declare module` 增补在本仓解析里看不见（照抄是 TS2339）；二是跨包 `declare module` 增补（如 `dsh-typert-registry` 给 `TypertRegistryContract` 加的成员）在声明树里读不到；三是签名里某个名字解析不到说明符。
单键强制退回的名单在 `domains.ts` 的 `indexedAccessMembers`；投影实现在 `src/project.ts`。整条丢掉签名不是退路：那会连带丢掉泛型相关性与一串 import，代价比索引访问大得多（口径是只有签名里真出现的名字才参与判定）。

## 清单说什么 ≠ 文件该是什么

判一个文件属于哪一侧、有没有某个出口，**看它自己**——有没有 `@generated` 头注、`@Injectable` 带不带 `name`、`package.json` 的 `exports` 里有没有那一项。
理由：清单与口述是**关于上游的描述**，不是关于我们文件的描述；两边不一致时，先怀疑统计口径，再怀疑清单，最后才怀疑代码。

## 判据

1. 判声明不判出现、三级证据各有反证、同名类型不抢名、抄不到的签名退回索引访问而不是裸名：`src/__tests__/semantic-export.spec.ts`、`export-forms.spec.ts`、`projection.spec.ts`、`declared-import-members.spec.ts`。
2. 手写物挡住写盘、`@generated` 孤儿不算冲突：`handwritten-conflicts.spec.ts`。
3. 手写自声明接管同名品牌名（判声明不判出现、全被接管不退回深路径）：`brand-takeover.spec.ts`。
4. 本规范没有「分域映射做成规则表」的口子：分域映射在 `domains.ts`，人改；生成器不猜。
