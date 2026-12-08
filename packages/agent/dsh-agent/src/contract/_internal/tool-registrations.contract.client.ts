// 注册项读口的契约（**我们自己的**，不是上游投影）：枚举「这个作用域注册了哪些工具」。
//
// 上游 alpha.3 之后 `ctx.tools` 只回答**根注册表**的条目：native 根给出该作用域的注册项，PTC 根只有
// `run_code` 一条（上游原话：「`ctx.tools` 上没有任何 API 能列出 PTC 根注册表的绑定」）。而模式白名单/
// 黑名单要靠注册项收窄程序绑定，读不到它们，收窄就是**静默失效**。
//
// 上游自己留着那份数据（`ToolsService.registrations`，形状恰好是 `Pick<Tools,'get'|'getAll'>`），
// 只是没开读口：`vendor/patches/web-host-seams/tools-registrations-read.patch` 把它的可见性从 `private` 放成 `readonly`。
// 本契约是那条补丁在**我们这侧**的门面——独立 `@Injectable`，由 `ToolRegistrationsDefault` 桥接；
// 不往 `Tools` 投影契约上加成员（投影契约「一条不多」）。
//
// 销账条件：上游自己开公开读口时，删补丁、把本契约的成员直接取 `ToolRuntime["registrations"]`
// 换成上游的公开面（或整个删掉，改由消费方读上游那一面）。
//
// 契约归属：本仓自造 —— 上游没有这个服务面（`registrations` 是 private，`Context` 上也没有这个键；
// 本仓靠 `vendor/patches/web-host-seams/tools-registrations-read.patch` 才读得到那份数据）。
//
// 为什么这里没有覆盖守卫：契约面全由生成器投影之后，守卫是手写时代对「手写契约 vs 上游」的同步检查；
// 而这条读口上游**没有公开面**（`registrations` 是 private，靠补丁才可读，`Context` 上也没这个键），
// 覆盖判据无可比对象。成员形状由 `RegistrationsRead` 直接约束：补丁那一面形状一变，上面两行当场报错。
import type ToolRuntime from "@deepseek-ai/dsh-tools";
import { Injectable } from "@morlay/zephyr";

/** 上游注册项读口的形状（补丁放开的那一位）。 */
type RegistrationsRead = ToolRuntime["registrations"];

@Injectable()
export abstract class ToolRegistrations {
  /** 解析一个名字在该作用域下的注册定义（被近层遮蔽或已被黑名单排除时是 `undefined`）。 */
  abstract readonly get: RegistrationsRead["get"];

  /** 该作用域可见的注册定义（不含根注册表的选择：PTC 根下也是这一份）。 */
  abstract readonly getAll: RegistrationsRead["getAll"];
}
