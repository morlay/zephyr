// `Events` 命名空间的转出壳。
//
// 手写版的 `contract/events.ts` 只放三个事件类（`tools/execute`、`tools/change`、`agent/request`），
// 并用 `export * as Events` 把它转出去。那个形态生成器不保留——它重写 `index.ts` 时只认
// `export * from "./x.ts"`（见 `devpackages/contract-generator/.agents/debts/20261207-契约面index的内联转出会丢.md`），
// 而生成器也不产命名空间。三个类如今住在生成物里（`../tools.events.ts` / `../agent.events.ts`，
// 连同上游其余事件一共 17 个），这里只把**同一个入口**留给消费方：`new Events.ToolChange()` 照旧。
import * as AgentEvents from "../agent.events.ts";
import * as ToolEvents from "../tools.events.ts";

/** 事件令牌的命名空间（`new Events.Xxx()` 的写法保持不变；成员比手写版多，那是上游的事件面）。 */
export const Events = { ...ToolEvents, ...AgentEvents };
