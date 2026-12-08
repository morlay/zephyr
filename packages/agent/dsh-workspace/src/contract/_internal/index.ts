// **手写契约的转出口**（人维护，不在生成清单里）。
//
// 这里住的是**生成器产不出来的**契约：
//   - `directory-picker-backend.ts`：上游 `NativeDirectoryPicker`（`dsh-host-directory-picker-native`
//     包）的 backend 能力面。那个上游包**没有 Context 声明**（它挂在
//     `dsh-host-directory-picker` 的 `directoryPicker` 服务下面），所以生成器看不到它。
//   - `workspace-id.ts`：工作区身份品牌（`WorkspaceId` 类型 + 铸造器）。上游把它放在**宿主包根**上，
//     按值转出会给契约面收一条到宿主根的运行期边（契约面被 ui 与扩展层引用）；生成器的品牌产物位只认
//     上游的 `src/brand.ts` 声明，这里的手写判据与铸造它产不出来。
export * from "./directory-picker-backend.ts";
export * from "./workspace-id.ts";
