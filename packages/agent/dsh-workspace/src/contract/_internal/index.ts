// **手写契约的转出口**（人维护，不在生成清单里）。
//
// 这里住的是**生成器产不出来的**契约：
//   - `workspace-id.ts`：工作区身份品牌（`WorkspaceId` 类型 + 铸造器）。上游把它放在**宿主包根**上，
//     按值转出会给契约面收一条到宿主根的运行期边（契约面被 ui 与扩展层引用）；生成器的品牌产物位只认
//     上游的 `src/brand.ts` 声明，这里的手写判据与铸造它产不出来。
//
// **`directoryPicker` 的 backend 能力面不再是手写的**：它那个 `capability()` 就在上游
// `DirectoryPicker` 的公开面上，生成物 `DirectoryPicker`（`src/contract/directory-picker.contract.ts`）
// 已经投影出来，手写那份是同一个面的第二份投影（同注册名 `directoryPicker`）。
export * from "./workspace-id.ts";
export * from "./workspace-vocabulary.contract.ts";
