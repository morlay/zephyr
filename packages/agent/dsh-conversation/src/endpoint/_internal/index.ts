// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 端点面交生成器后，生成器产不出的端点住这里。**别把新东西随手塞进来**：先回答「上游有没有
// `@Remote` 方法、生成器为什么不产」，写不出理由就是该回去修生成器。
//
// 一、**本仓自造的 wire 组**（`tool-results.endpoint.ts`）：上游 `dsh-client-ui-trajectory` 的 host
//   `contextServices` 是空表（`DOMAINS` 里那条注释原话：「上游没有服务可投影」），这一组是本仓为两端
//   互通**自己开的端口**，生成器没有声明可投影，所以人写。形状从上游派生，手写的只有「组 + 方法 + 参数表」。
//   （`fileReferences` 也不在此列：上游 0.2.3 起它归 `@deepseek-ai/dsh-file-reference`，本包的生成物
//   `endpoint/file-references.endpoint.ts` 就是那一组的契约。）
//
// 二、**纯类型转出**（`session-status-vocabulary.ts`）：生成器只投影服务与端点，不转出上游词汇；
//   浏览器半取那几个类型不该引上游包根，所以在这一面转出。
//
// 组名不在这里：组名的 home 是契约类上的 `@RemoteGroup`，按名字等 / 读面时直接传契约类。
export * from "./session-status-vocabulary.ts";
export * from "./tool-results.endpoint.ts";
