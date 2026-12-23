// 插槽机制的对外出口：位置、座位、注册与读数、作用域。生成物与各 domain 只从这里取。
export * from "./slot.ts";
export * from "./scope.ts";
// 按需加载的**登记面**（`SlotRegistrar` 与路由预取共用）：只出类型与预取函数，加载壳的渲染细节不出面。
export {
  prefetchSeatLoader,
  type SeatLoaderCache,
  type SeatLoaderLoad,
  type SeatLoaderRegistration,
} from "./seat-loader.ts";
