# 包内代码布局

本包 `src/` 的分文件规则：一件事只有一个 home，找东西靠名字而不是记忆；依赖方向与模块边界见[完整库设计](../designs/20261120-完整库设计.md)的「设计与边界」。

## 分文件

1. **一个文件一个概念**（必须）：表定义、方言、片段、表达式、表句柄、连接与执行、迁移、错误、测试面各自成文件或目录。
   判据：评审人工——改一个概念只该动一个文件，一个文件里出现两套无关概念即不合。
2. **入口只转出**（必须）：`index.ts` 只 re-export，不改写语义（唯一例外是 `columnSql` 以 `columnRefSql` 名字转出）。
   判据：评审人工——`index.ts` 里没有函数、常量、类声明。
3. **对外面只有两个出口**（必须）：用法只经包根 `.` 与 `./testing`，深层文件不进公开面。
   判据：包内测试按包名 import（等于顺带守住出口）；包出口与依赖面判据（`just lint`、`just audit`）绿。
4. **表句柄按变化节奏拆**（必须）：类型、句柄、写渲染、查询渲染、值归一各一份。
   判据：评审人工——写语句渲染只在 `table/render.ts`、查询渲染只在 `table/select.ts`、值归一只在 `table/normalize.ts`，`table/` 下出现第二处渲染或第二处归一即不合。
5. **连接按概念拆**（必须）：两方言各一份原语实现；队列、生命周期、库身份、库级操作各自成文件，不塞进方言文件。
   判据：评审人工——事务语义只有两处实现（`database/sqlite.ts` / `database/postgres.ts`）。
6. **方言取值只有一个 home**（必须）：列类型、引号、DDL、结构探测、能力矩阵只在 `dialect.ts`；渲染期的方言分支一律用 `only(dialect, …)`。
   判据：评审人工——新增方言只改 `dialect.ts` 与 `database/` 的一个文件；`dialect.ts` 之外不新增方言名分支。
7. **跨目录不反向 import**（必须）：`database/` 不 import `table/` 的渲染（`table/render.ts` / `table/select.ts`），`table/` 不 import 驱动类型（`node:sqlite` / `pg`）。
   判据：评审人工——`table/` 里出现驱动 import 或 `database/` 里出现表句柄渲染即不合。

## 判据

1. 包出口与依赖面：`just lint`、`just audit`。
2. 格式与风格：`pnpm exec oxlint packages/zephyr/zephyr-rdb`、`pnpm exec oxfmt --check .`。
3. 分文件与归属的判断：评审人工——文件放错地方看不出来，只有改动时显形；怎么验证归[如何验证](./HOW_TO_VERIFY.md)。
