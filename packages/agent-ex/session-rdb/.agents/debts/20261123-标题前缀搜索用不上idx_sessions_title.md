# 标题前缀搜索用不上 idx_sessions_title（SQLite 上整表扫）

状态：未销账——前缀段比的是折过大小写的值，条件对不上建在原列上的索引，计划是 `SCAN t_sessions`。
位置：`src/data/store/session-ops.ts`（`sessionRowsSearchCondition`）· `src/data/entities/v3/sessions.ts`（`idx_sessions_title`）· 判据 `src/admin/__tests__/search-filter.spec.ts`（PG 对照 `search-filter.pg.spec.ts`）

## 现象

前缀段两方言两种写法、判据都是「折过大小写的前缀」：SQLite 是 `lower(f_title) >= ? AND lower(f_title) < ?`，PG 是 `like(lower(f_title), 'x%')`；全文段同一口径。
索引建在原列上，于是它没有任何查询读者，只有定义。

## 影响

会话数上千后第一段就全表扫一遍并对每行算 `lower()`，`COUNT` 与翻页各扫一次；当前量级（数十到数百会话）只感到慢一点。

## 触发条件

标题搜索成为热点：会话数上千，且搜索是常用动作（前端防抖后每次输入都打一枪 `rows`）。

## 销账条件

SQLite 的前缀段计划是 `SEARCH t_sessions USING INDEX …`、PG 同一条也走索引，且 `search-filter.spec.ts` 里那条「整表扫」的判断换成正向断言。

## 不修的理由

两条改法都卡在框架层的表达力上：给列加 collation（`COLLATE NOCASE` 只折 ASCII），或加 `title_lower` 归一列（写路径维护 + 既有库回填）。
本包只能声明列名与普通索引——等框架层先支持其中一种。
