# zephyr-rdb（关系库工具）

框架层的通用库：表定义驱动的关系库工具包——一份表定义同时算出 DDL、启动迁移与类型化的表句柄（SQLite 与 PostgreSQL 共用一套代码）；持久化实现方引用（消费），业务侧只拿到注入的 `Database`，不接触方言、连接或 SQL。
上下文边界见仓库根 [定义权地图](../../../../.agents/GLOSSARY-MAP.md)。

## 术语

### 表与结构

**表定义**：
`defineTable({ name, columns, indexes, … })` 的产物：一份声明同时算出 DDL、启动迁移（`ensureSchema`）与类型化的表句柄（`database.table(表定义)`）；写语句的列与枚举值必须在表定义里，写错在构造期就报。
表定义里不写外键——引用完整性归各域写路径，见[表定义不支持外键](./adrs/20261209-不支持外键.md)。

**方言**：
数据库品种的适配面（`sqlite` / `postgres`）：类型映射、引号、DDL、结构探测与能力矩阵（`supports(capability)`）都归它一处；缺能力抛 `DbError("unsupported")`，不降级。
`Dialect` 是唯一的方言接缝，只承诺这两种。见[完整库设计](./designs/20261120-完整库设计.md)。
_避免使用_：驱动（只有 `node:sqlite` 与 `pg`）

**迁移**：
`ensureSchema` 与 `runMigrations`：只做增——缺表建表、缺列补列、缺索引补索引（唯一约束改了列时按定义重建那张表）；列类型 / 可空 / 默认值的变化只报告（`drift`，`fix: "manual"`）。
不回滚、不自动建 schema；并发迁移靠方言能力互斥（PG advisory lock / SQLite 立即事务）。见[完整库设计](./designs/20261120-完整库设计.md)。

**库身份**：
`identity`（`{ name, version }`）与 `readIdentity()`：打开库即认领或校验，不符抛 `DbError("identity")`。SQLite 落 `application_id`（名字只存 32 位指纹）与 `user_version`，PostgreSQL 落 schema 注释。
同进程同库的写队列也按库身份共享。见[读写通道的作用域与失败面](./designs/20261120-读写通道的作用域与失败面.md)的「设计与边界」。
