# append 事件的 `sourceEventSeqs` 不落库（读面只看得到 replace 类引用）

状态：未销账——写路径把这一格从载荷里剔掉，读视图只对 replace 事件重算。
位置：`src/data/store/log/rows.ts`（`fData` 的拼装）· `src/data/store/read-view/surface.ts`（`recomputeReplaceProvenance`）

## 现象

写路径把事件拼成 `fData = JSON.stringify({ ...envelope, data })`，`sourceEventSeqs` 与 `surfaceOp` 都不进载荷（后者转落到桥接列 `f_surface_op`）。
读回来时只对 replace 事件按 surface 规则重算；append 事件这一格永远是空。

## 影响

`traceEvent` 的 `derivedEventSeqs` 只看得到 replace 引用，轨迹面板少一批边；任何依赖 append 引用的读面读空且不报错——静默少数据。

## 触发条件

读面第一次真的要用「谁引用了这条 append 事件」（轨迹、来源追溯、按引用做级联的动作都算）。

## 销账条件

有一条用例断言 append 事件引用了谁、并断言 `traceEvent` 的 `derivedEventSeqs` 覆盖到 append。

## 不修的理由

要么加列（一次结构迁移 + 回填），要么由桥接列 + surface 规则在读视图统一推导（改全部读路径的口径）；两条都要单独一轮，且当前没有消费方按它做判断。
