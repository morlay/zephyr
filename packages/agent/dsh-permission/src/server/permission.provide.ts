import { configure, provide } from "@morlay/zephyr";
import { PERMISSION_PRESETS } from "@morlay/dsh-permission";
import { ApprovalDefault } from "@morlay/dsh-permission";
import { PermissionDefault } from "@morlay/dsh-permission";
import { UserQuestionQueueDefault } from "@morlay/dsh-permission";
import { UserQuestionsEndpointDefault } from "./user-questions.endpoint.ts";
import { PermissionPresetsEndpointDefault } from "./permission-presets.endpoint.ts";
import { CuaAccessEndpointRow } from "./cua-access.endpoint.ts";
import { ToolAskUser } from "@morlay/dsh-permission";

/**
 * 权限域的**唯一装配入口**（宿主半）。默认档位 `workspace-write`。
 *
 * 配置走 `configure`（`provide` 的第二个参数）；装配面要换档位就传 feature：
 * `providePermission(configure(PermissionDefault, { defaultPreset: mode }))`。
 */
export const providePermission = provide(
  [
    ApprovalDefault,
    PermissionDefault,
    // 用户提问的队列：`userQuestions/*` 两条远端端点转发到它。
    UserQuestionQueueDefault,
    // 浏览器侧（`ui-user-questions` / `ui-permission-presets`）按 descriptor 调的两组：
    // 没有这两个宿主实现，mux 会把调用报成「没有实现」。两组各自的 descriptor 与注册都写在
    // 端点行的 `@RemoteGroup` 上（由装载入口统一读）。
    UserQuestionsEndpointDefault,
    PermissionPresetsEndpointDefault,
    // `cuaAccess/*`（应用级授权）的 wire 面：上游 `@deepseek-ai/dsh-cua` 在本仓一行都没装，所以这一行
    // 只做「有行 + 显式报错」——浏览器调到它得到一条指名道姓的错误，而不是没人应答的 404。
    CuaAccessEndpointRow,
    // 模型面向的 `ask_user_question`：工具行本来就都是 per-agent 的（`@AgentScoped()` + `AgentScopedRows`），
    // 与 `ToolBash` / `ToolJobs` / `ToolWeb` 同口径——它们也都住在各自域的整入口里。
    ToolAskUser,
  ],
  [
    configure(ApprovalDefault, { policy: PERMISSION_PRESETS["workspace-write"].approval }),
    // 默认档位显式给：不靠「沙箱默认值 + 批准默认值」反推（两边默认值漂移时反推会得到另一个档位）。
    configure(PermissionDefault, { presets: PERMISSION_PRESETS, defaultPreset: "workspace-write" }),
  ],
);
