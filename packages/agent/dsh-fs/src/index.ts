// fs 域的包根：上游实现类与值面。
//
// 实现不在本包：它要 `SandboxPolicy` 才能 mount，住在沙箱域的行里（`@morlay/dsh-sandbox` 的 `FsSandbox`）。
// 契约（`Fs`）走 `@morlay/dsh-fs/contract`——包根带宿主实现，跨面转出会把宿主拖进前端 bundle。
// `./endpoint` 只用于两端共用的声明（本包没有 remote 面，所以那条出口不开）。
// 上游的**实现类** `LocalFileSystem`（消费方 `configurable-sandbox` 的行继承它做围栏）：直接从这里转出，
// 不再套一层只做转出的 `local-file-system.ts`。它是实现不是契约，所以放包根、不进 `./contract`。
export { default as LocalFileSystem } from "@deepseek-ai/dsh-fs-local";

// 上游 fs 的**值面**（宿主侧）：`FsError` 要 `instanceof` 分派、`FsVersion` 是版本品牌的铸造函数。
// 契约面只留类型（前端不用它们），值与铸造都在包根——这一层因此对两端都友好。
export { FsError, FsVersion } from "@deepseek-ai/dsh-fs";
