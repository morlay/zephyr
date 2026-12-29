// 会话跟随的工作区环境：上游 `@deepseek-ai/dsh-session-environment` 经 `fromCordis` 接管。
//
// 上游那一行（dsh-base 自带，无配置、不发布服务）在 turn 起点记录会话跟随的默认环境，并把该环境里
// **主目录之外**的目录经 `ctx.sandboxPolicy.registerWritableRoot` 注册成这个会话的可写根：工作区里
// 新加的文件夹（添加工作区 / 编辑工作区）在下一个 turn 就直接可写，不必逐次授权。
import * as SessionEnvironmentPlugin from "@deepseek-ai/dsh-session-environment";
import { Injectable, Logger, inject } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Agents, SystemPrompt } from "@morlay/dsh-agent/contract";
import { Fs } from "@morlay/dsh-fs/contract";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";
import { SessionProjections } from "@morlay/dsh-session/contract";
import { WorkspaceRegistry } from "@morlay/dsh-workspace/contract";

@Injectable()
export class SessionEnvironment extends fromCordis(SessionEnvironmentPlugin, {
  // 上游 `inject` 声明的五个服务名各交一份契约令牌；`logger` 是上游按 `ctx.logger` 读的诊断面。
  // `workspaceRegistry` 不在上游 `inject` 里（按 `ctx.get` 读的可选服务）：可选注入——装配没有注册表时
  // 键不交出去，上游按「没有注册表」处理，不报缺依赖。
  deps: {
    agents: Agents,
    fs: Fs,
    sandboxPolicy: SandboxPolicy,
    sessionProjections: SessionProjections,
    systemPrompt: SystemPrompt,
    workspaceRegistry: inject.optional(WorkspaceRegistry),
    logger: Logger,
  },
}) {}
