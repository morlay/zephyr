// 框架的**测试面**：业务包的测试只从这里拿测试入口。
//
// DI 的内部表示（令牌元数据、契约面、注入占位、局部替身）是装配器的实现细节，不进这个出口，
// 也不该被业务测试读到：想知道「装配对不对」就按行为断言——`app.get(令牌)` 拿到实例，
// 或它被注入到某处后表现正确；要替身就写 `{ provide: 令牌, useValue: ... }`。
//
// 临时目录不在这里：它是 `AppEnv` 的实现细节（`@morlay/zephyr-app/testing` 的 `appEnv` fixture）。
//
// **源码解析与判据的机制面**在这里，是因为它们不只服务一条判据：读 `@RemoteGroup` 声明的判据分布在
// 各自的承载者包里（挂载面 / 契约方法集），解析器与比对机制只有一份，判据与它的主体各自在本包。
export { describe, expect, test } from "vitest";
export {
  classAfter,
  remoteGroupDeclarationsOf,
  type RemoteGroupDeclaration,
} from "./remote-group-source.ts";
export {
  auditOf,
  extraMethodsOf,
  livenessViolationsOf,
  missingMethodsOf,
  unimplementedHostMethodsOf,
  unmatchedGroupsOf,
  type RemoteContractAudit,
  type RemoteContractScope,
} from "./remote-contract-methods.ts";
