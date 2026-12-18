// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 端点面交生成器后，生成器产不出的东西住这里。**别把新东西随手塞进来**：先回答「上游有没有
// `@Remote` 方法、生成器为什么不产」，写不出理由就是该回去修生成器。
//
// **wire 词汇别名**（`subagents-wire.ts`）：生成器产端点类，不产本仓的语义名（`…Value` / `…Request`）。
//   别名是给宿主实现与 spec 读的，改掉它要连 wire 文档与消费方一起动；形状仍逐字取上游 `control-types`。
//
// 组名不在这里：组名的 home 是契约类上的 `@RemoteGroup`，按名字等 / 读面时**直接传契约类**
// （读口 `RemoteGroupFaces`：`faces.faceOf(SubagentsEndpoint)` / `require(...)`），不再有 `xxxGroupName()` 这层转发。
export * from "./subagents-wire.ts";
