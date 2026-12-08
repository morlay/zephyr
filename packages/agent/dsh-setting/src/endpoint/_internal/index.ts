// **手写端点的转出口**（人维护，不在生成清单里）。
//
// 端点面交生成器后，生成器产不出的东西住这里。**别把新东西随手塞进来**：先回答「生成器为什么不产」，
// 写不出理由就是该回去修生成器。
//
// 一、`remote-descriptors.ts`：上游**具名 descriptor** 的转出（`SETTINGS_REMOTE`）。生成器只在组类上写
//   匿名 `loadTypertRemote`，不产具名转出；而 `$mount` / `remotes.register` 要的就是上游那一个对象。
// 二、`group-names.ts`：`settingsGroupName()` 是 `groupNameOf(契约类)` 的一行包装，生成器不产取值面。
//   deps 键（`remoteNamespaceKey(…)`）与按名等命名空间都按它取，组名字面量只许在装饰器出现一次。
export * from "./group-names.ts";
export * from "./remote-descriptors.ts";
