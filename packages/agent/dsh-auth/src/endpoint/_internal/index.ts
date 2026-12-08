// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 本包的端点面**整面都是手写物**：生成器对本包不产任何 endpoint——`credentials` 那一组的上游是
// `@deepseek-ai/dsh-api-settings-controller`，它在 `DOMAINS` 里归 `@morlay/dsh-setting`，生成物在那边
// （`dsh-setting/src/endpoint/credentials.endpoint.ts`，带 `loadTypertRemote`）。
//
// `credentials.endpoint.ts`：本包留这一份是因为**宿主实现住本包**（`server/credentials.endpoint.ts`
// 要 `extends CredentialsEndpoint`），而端点面是两端共用的那一条依赖边（`endpoint → contract` 之外的
// 唯一合法出口）。同一个 wire 组的两份声明这件事记在 `dsh-setting` 的 `__tests__/remote-contract-methods.spec.ts:16`
// 的注释里；销账方向是让本包直接 `extends` `@morlay/dsh-setting/endpoint` 那一份，归 auth 域下一次收口。
export * from "./credentials.endpoint.ts";
