// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 端点面交生成器后，生成器产不出的东西住这里。**别把新东西随手塞进来**：先回答「生成器为什么不产」，
// 写不出理由就是该回去修生成器。
//
// 一、`endpoint-vocabulary.ts`：`…SetRequest` / `…SetValue` / `…CallId` 这层**语义别名**生成器不产
//   （它直接写上游原始类型名），而宿主实现与 spec 都按这些名字取形状。
//
// 具名 remote descriptor 与组名助手都不在这里了：挂载归装载行（descriptor 由契约上的 `loadTypertRemote` 给），
// 按名字等 / 读面时直接传契约类。
export * from "./endpoint-vocabulary.ts";
