// 只引用一个包（`@morlay/zephyr-app`）：清单非空，但**声明依赖**里的已知样本
// `@morlay/dsh-conversation` 没被枚举进来 —— `compile()` 必须在**构建前**就点名报错（不跑真打包）。
// 副作用导入写成「引用一个成员」：这份 fixture 要的是**依赖图里有这个包**（不是它的某个 API），
// `void` 掉的引用让「非空清单」这件事在代码里可见，也不用靠未赋值导入。
import * as zephyrAppClient from "@morlay/zephyr-app/ui";

void zephyrAppClient;

export const boot = 1;
