// **手写契约的转出口**（人维护，不在生成清单里）。
//
// 这里住的是**生成器产不出来的**契约：
//   - `terminal-session-id.ts`：终端会话身份品牌（`TerminalSessionId` 类型 + 铸造器）。上游把它放在**包根**上
//     （`./types` 不在包 `exports` 里），按值转出会给契约面收一条到上游包根的运行期边；生成器的品牌产物位只认
//     上游的 `src/brand.ts` 声明，这里的手写判据与铸造它产不出来。
export * from "./terminal-session-id.ts";
