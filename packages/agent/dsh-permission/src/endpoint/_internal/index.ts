// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 端点面交生成器后，生成器产不出的东西住这里。**别把新东西随手塞进来**：先回答「生成器为什么不产」，
// 写不出理由就是该回去修生成器。
//
// 一、`remote-descriptors.ts`：上游**具名 descriptor** 的转出（`PERMISSION_PRESETS_REMOTE` /
//   `USER_QUESTIONS_REMOTE`）。生成器只在组类上写匿名 `loadTypertRemote`，不产具名转出；而 `$mount` /
//   `remotes.register` 要的就是上游那一个对象。
// 二、`group-names.ts`：`permissionPresetsGroupName()` / `userQuestionsGroupName()` 是
//   `groupNameOf(契约类)` 的一行包装，生成器不产取值面（deps 键与按名等命名空间都按它取）。
// 三、`endpoint-vocabulary.ts`：`…SetRequest` / `…SetValue` / `…CallId` 这层**语义别名**生成器不产
//   （它直接写上游原始类型名），而宿主实现与 spec 都按这些名字取形状。
export * from "./group-names.ts";
export * from "./endpoint-vocabulary.ts";
export * from "./remote-descriptors.ts";
