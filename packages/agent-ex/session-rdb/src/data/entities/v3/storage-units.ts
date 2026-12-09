import { defineTable } from "@morlay/zephyr-rdb";

// 域存储的单元元数据：一个域一行，`version` 是它盖在介质上的版本戳。表名与列名都照上游
// `storage-sqlite`（`units(name, version)`）——同一份形状，换介质不用换读法。
//
// 列名 `name` 与表句柄自己的 `.name`（表名）同名：句柄代理优先给列引用，所以取这列写
// `units.column("name")`，别写 `units.name`。
export const storageUnits = defineTable({
  name: "units",
  columns: {
    name: { type: "text", primaryKey: true, notNull: true },
    version: { type: "integer", notNull: true },
  },
});

// 域的 global 单例：一个域最多一行（声明里没有 global 的域不写）。
export const unitGlobals = defineTable({
  name: "unit_globals",
  columns: {
    unit: { type: "text", primaryKey: true, notNull: true },
    value: { type: "text", notNull: true },
  },
});
