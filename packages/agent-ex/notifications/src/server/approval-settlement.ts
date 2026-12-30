// 挂起审批请求的枚举与结算（宿主半内部面，不是 wire 形状）。
//
// 挂起与否以 `TypertGateway.getPendingRemoteEvents()` 为准，可读信息（工具名 / 调用 id / 原因）从会话日志里
// 「asked 但未 decided」的审批审计事件补齐；结果是一组句柄（挂起身份 + 可读信息 + 结算函数），由通知服务拿它
// 与通知条目配对（对账）或直接结算（决定）。
//
// 结算要动的是**网关里那条挂起的转发请求**（`approval/request` 的 waterfall）。上游 `TypertGateway` 的公开面
// 没有结算方法（`$events/result` 那条路要活跃客户端的 `clientId` 与 peer，宿主侧拿不到），所以这里按运行期
// 形状调上游 gateway 的私有结算面（`pendingRemoteEvents` 表 + `settleRemoteEvent`）——与 `zephyr-app` 的
// `WireDispatchDefault` 反射 `dispatchRpc` 同一先例：取不到就告警 / 抛错，不静默。
// 结算后的效果：挂起表删该项、`Approval.request` 拿到决定、会话日志写 `approval/decided`、向客户端推取消帧。
import { ToolCallId } from "@morlay/dsh-agent/contract";
import { SessionId, type Session, type Sessions } from "@morlay/dsh-session/contract";
import type { TypertGateway } from "@morlay/zephyr-app/contract";
import type { ApprovalDecision, PendingApprovalTarget } from "@morlay/notifications/contract";

/** 审批类转发事件的前缀（名单里 approval 类只有 `approval/request`）。 */
const APPROVAL_EVENT_PREFIX = "approval/";

/** 会话日志里的审批审计事件（上游 `ApprovalService.request` 成对 append）。 */
const APPROVAL_ASKED = "approval/asked";

const APPROVAL_DECIDED = "approval/decided";

/** 一条还在挂起的审批请求的可读信息（来自 `approval/asked`）。 */
interface ApprovalAudit {
  readonly toolName: string;
  readonly callId?: string;
  readonly reason?: string;
}

/** 一条挂起的审批请求：身份 + 可读信息 + 结算它的句柄。 */
export interface PendingApprovalHandle {
  /** 挂起请求的身份（agent + 事件名，可点名工具调用）。 */
  readonly target: PendingApprovalTarget;
  /** 要批准的工具名（来自 `approval/asked`）。 */
  readonly toolName?: string;
  /** 请求批准的原因（来自 `approval/asked`）。 */
  readonly reason?: string;
  /**
   * 把这条挂起请求结算成 `decision`（成功即从挂起表里消失）。
   * @param decision - 批准一次或拒绝。
   */
  settle(decision: ApprovalDecision): void;
}

/** 上游 gateway 挂在表里的那条记录里我们要的两样：挂起事件名与归属 agent。 */
interface UpstreamFrame {
  readonly event: string;
  readonly agentId: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 一条挂起记录的帧字段（按运行期形状读：上游私有类型不在这里）。 */
function frameOf(pending: unknown): UpstreamFrame | undefined {
  if (typeof pending !== "object" || pending === null) return undefined;
  const frame: unknown = Reflect.get(pending, "frame");
  if (typeof frame !== "object" || frame === null) return undefined;
  const event: unknown = Reflect.get(frame, "event");
  const agentId: unknown = Reflect.get(frame, "agentId");
  if (typeof event !== "string" || typeof agentId !== "string") return undefined;
  return { event, agentId };
}

/** 上游 gateway 的挂起表与结算方法（私有面，按运行期形状取）。 */
interface UpstreamSettlement {
  readonly rows: () => readonly unknown[];
  readonly settle: (row: unknown, decision: ApprovalDecision) => void;
}

/**
 * 取上游 gateway 的挂起表与结算方法。
 * @param gateway - `typertGateway` 的值（上游实例）。
 * @returns 结算面；上游没有这两样时 `undefined`。
 */
function settlementOf(gateway: TypertGateway): UpstreamSettlement | undefined {
  const value: unknown = gateway;
  if (typeof value !== "object" || value === null) return undefined;
  const table: unknown = Reflect.get(value, "pendingRemoteEvents");
  const settle: unknown = Reflect.get(value, "settleRemoteEvent");
  if (!(table instanceof Map) || typeof settle !== "function") return undefined;
  return {
    rows: () => [...table.values()],
    settle: (row, decision) => {
      Reflect.apply(settle, value, [row, { kind: "result", value: decision }]);
    },
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 会话日志里「已 ask、还没 decided」的审批请求（时间序）。 */
async function openApprovalAudits(session: Session): Promise<readonly ApprovalAudit[]> {
  const open = new Map<string, ApprovalAudit>();
  for (const event of await session.readEvents()) {
    // 先摊平到 `unknown`：事件的联合类型会把 `data` 窄成各个分支的形状，审计字段只按结构读。
    const record: unknown = event;
    if (!isRecord(record)) continue;
    const data: unknown = record.data;
    if (!isRecord(data)) continue;
    if (record.type === APPROVAL_ASKED) {
      if (typeof data.id !== "string" || typeof data.toolName !== "string") continue;
      open.set(data.id, {
        toolName: data.toolName,
        ...(typeof data.callId === "string" ? { callId: data.callId } : {}),
        ...(typeof data.reason === "string" ? { reason: data.reason } : {}),
      });
      continue;
    }
    if (record.type === APPROVAL_DECIDED && typeof data.id === "string") open.delete(data.id);
  }
  return [...open.values()];
}

async function auditsOf(
  sessions: Sessions | undefined,
  agentId: string,
  warn: (message: string) => void,
): Promise<readonly ApprovalAudit[]> {
  if (sessions === undefined) return [];
  const session = sessions.get(SessionId(agentId));
  if (session === undefined) return [];
  try {
    return await openApprovalAudits(session);
  } catch (error: unknown) {
    warn(`notifications: 读会话 ${agentId} 的审批审计事件失败：${messageOf(error)}`);
    return [];
  }
}

/**
 * 列出挂起的审批请求句柄（arrival order）。
 * @param gateway - 网关（`undefined` = 装配没有网关，结果为空）。
 * @param sessions - 会话面（`undefined` 或读不到日志时只给身份，没有可读信息）。
 * @param warn - 读会话日志失败或上游没有结算面时的告警。
 * @returns 挂起请求句柄。
 */
export async function pendingApprovalHandles(
  gateway: TypertGateway | undefined,
  sessions: Sessions | undefined,
  warn: (message: string) => void,
): Promise<readonly PendingApprovalHandle[]> {
  if (gateway === undefined) return [];
  const settlement = settlementOf(gateway);
  if (settlement === undefined) {
    warn(
      "notifications: 上游 gateway 没有挂起事件的结算面（pendingRemoteEvents / settleRemoteEvent）",
    );
    return [];
  }
  const rows: { readonly row: unknown; readonly frame: UpstreamFrame }[] = [];
  for (const row of settlement.rows()) {
    const frame = frameOf(row);
    if (frame === undefined || !frame.event.startsWith(APPROVAL_EVENT_PREFIX)) continue;
    rows.push({ row, frame });
  }
  if (rows.length === 0) return [];
  const audits = new Map<string, readonly ApprovalAudit[]>();
  for (const agentId of new Set(rows.map((entry) => entry.frame.agentId))) {
    audits.set(agentId, await auditsOf(sessions, agentId, warn));
  }
  const next = new Map<string, number>();
  return rows.map(({ row, frame }) => {
    // 同一个 agent 的挂起项与「asked 未 decided」的审计事件都按时间序：第 k 条挂起项就是第 k 条审计。
    const index = next.get(frame.agentId) ?? 0;
    next.set(frame.agentId, index + 1);
    const audit = audits.get(frame.agentId)?.[index];
    return {
      // 上游 `Agent.id` 就是 `SessionId`：挂起事件按 agent 归属，agent 的身份直接当会话 id 用。
      target: {
        agentId: SessionId(frame.agentId),
        event: frame.event,
        ...(audit?.callId === undefined ? {} : { callId: ToolCallId(audit.callId) }),
      },
      ...(audit === undefined
        ? {}
        : {
            toolName: audit.toolName,
            ...(audit.reason === undefined ? {} : { reason: audit.reason }),
          }),
      settle: (decision: ApprovalDecision) => settlement.settle(row, decision),
    };
  });
}
