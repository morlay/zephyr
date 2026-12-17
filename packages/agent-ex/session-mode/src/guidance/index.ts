// 工具说明出口：`groups.ts` 只做签名渲染（`interface ToolsSdk`），`tool-groups.ts` 做分组推导（上游 `guidance.section`）。
// 包内的 PTC 骨架、收口与面板都从这里取；外部（别的包）同样按包名子路径引。
export * from "./groups.ts";
export * from "./tool-groups.ts";
