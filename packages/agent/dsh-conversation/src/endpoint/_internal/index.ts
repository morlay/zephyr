// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 端点面交生成器后，生成器产不出的端点住这里。**别把新东西随手塞进来**：先回答「上游有没有
// `@Remote` 方法、生成器为什么不产」，写不出理由就是该回去修生成器。
//
// 一、**本仓自造的 wire 组**（`tool-results.endpoint.ts`）：上游 `dsh-client-ui-trajectory` 的 host
//   `contextServices` 是空表（`DOMAINS` 里那条注释原话：「上游没有服务可投影」），这一组是本仓为两端
//   互通**自己开的端口**，生成器没有声明可投影，所以人写。形状从上游派生，手写的只有「组 + 方法 + 参数表」。
//   （`fileReferences` 不在此列：它的上游 descriptor 是 `api-session-controller` 的 `sessionFileReferences`，
//   `DOMAINS` 归会话域，三份声明都在 `@morlay/dsh-session/endpoint` 的生成物里，本包只取组名。）
//
// 二、**组名助手**（`group-names.ts`）：生成器产契约类与装饰器，不产 `xxxGroupName()` 取值面。
//   组名的字面量只许有装饰器一处，消费方（`remoteNamespaceKey(…)` 的 deps 键）走这一层转发。
//
// 三、**纯类型转出**（`session-status-vocabulary.ts`）：生成器只投影服务与端点，不转出上游词汇；
//   浏览器半取那几个类型不该引上游包根，所以在这一面转出。
export * from "./group-names.ts";
export * from "./session-status-vocabulary.ts";
export * from "./tool-results.endpoint.ts";
