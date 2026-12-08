// `settings` 组的 **上游 wire descriptor**（具名转出）。
//
// 为什么不能只靠生成物上的 `loadTypertRemote`：那一份是**匿名、懒加载**的绑定，生成器不产具名转出；
// 而 `$mount` 与 `typert.remotes.register` 要的是**同一个对象**。自己拿组契约再编译一份 descriptor
// 就是两份 wire 声明——两份对不上时只有运行期才炸（`session/list` 的 `_request` vs `request` 就是这么来的）。
// 所以这一份转出必须留着：上游控制器就是宿主实现，descriptor 只有它这一个来源。
export { TYPERT_REMOTE as SETTINGS_REMOTE } from "@deepseek-ai/dsh-api-settings-controller/remote";
