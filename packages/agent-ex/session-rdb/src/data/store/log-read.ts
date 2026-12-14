// 读一个会话的日志行：**唯一的入口**（读路径、查询面、端点、日志入口都从这里取行）。
//
// 一条读法要说清四件事，参数就这四个：读谁的、`seq` 窗口（含起不含止）、地板要不要按压缩段抬、要不要事件体。
// 继承会话的「父段 + 自己的段」由读模型负责拼（`read-model` 的段条件），这里只按窗口与条件过滤，
// 所以「按两段取行再按 seq 合并」只有一份实现。见 `.agents/standards/READ_PATH.md`。
import type { Condition } from "@morlay/zephyr-rdb";
import { E, between, gte } from "@morlay/zephyr-rdb";
import type { SessionId } from "@morlay/dsh-session/contract";
import type { Backend, EventRow, SegmentRow, SessionRow } from "../backend.ts";

export interface LogReadDeps {
  readonly ready: Promise<void>;
  backend(): Backend;
}

/** 一次读的请求：窗口 + 地板 + 事件列条件 + 要不要事件体。 */
export interface LogRowsRequest {
  readonly id: SessionId;
  /** `seq` 窗口：`fromSeq` 含、`toSeq` 不含；省略即整段。 */
  readonly fromSeq?: number;
  readonly toSeq?: number;
  /** `segment`：窗口起点按压缩段抬到段边界（段里的行已被压缩收走）。 */
  readonly floor?: "estimate" | "segment";
  /** 事件列条件（surface / 筛选）：进 WHERE，只返回命中行。 */
  readonly condition?: Condition;
  /** `false` 时只取坐标四列（不取 `f_data`：列表与判据用不到事件体）。 */
  readonly payload: boolean;
}

/** 一次读的结果：会话行、实际读的起点、行（事件体或坐标）。 */
export interface LogRowsResult {
  readonly row: SessionRow;
  /** 行按 seq 升序；`payload: false` 时 `fData` 是空串（其余列齐全）。 */
  readonly rows: readonly EventRow[];
  /** 实际读的起点（压缩段可能把它抬过请求的 `fromSeq`）。 */
  readonly fromSeq: number;
  /** 这次抬升是不是压缩段给的（true = 权威边界，段之前没有可读的行）。 */
  readonly floorRaisedBySegment: boolean;
}

/**
 * 日志行的读入口（只读 `backend.reads`，不碰写事务）。
 * @param deps - 后端与就绪点。
 * @returns 读方法（窗口 / 地板 / 条件 / 事件体四件事各一个参数）。
 */
export function createLogRead(deps: LogReadDeps) {
  return {
    /**
     * 读一个会话的行。
     * @param request - 窗口 / 地板 / 条件 / 事件体。
     * @returns 会话行与实际读到的行；会话不存在时 undefined（谁来报 not found 由调用方决定）。
     */
    async read(request: LogRowsRequest): Promise<LogRowsResult | undefined> {
      await deps.ready;
      const reads = deps.backend().reads;
      const id = String(request.id);
      const row = await reads.getSession(id);
      if (row === undefined) return undefined;
      const requested = request.fromSeq ?? 0;
      const fromSeq =
        request.floor === "segment"
          ? segmentFloor(await reads.listSegments(id), requested)
          : requested;
      const rows = await readRows(reads, id, fromSeq, request);
      return {
        row,
        rows,
        fromSeq,
        floorRaisedBySegment: request.floor === "segment" && fromSeq > requested,
      };
    },
  };
}

type ReadModel = Backend["reads"];

// 窗口条件 + 调用方的条件合成一句 WHERE；`payload: false` 走窄列（四列坐标），不取 `f_data`。
//
// 三种读各走各的取行口（读的量不同，判据也不同）：整段用 `getEventRows`（一次取完）、带窗口或条件
// 的用 `selectEventRows`/`selectEventMetas`（条件进 WHERE）。地板（`fromSeq`）已经在调用方算好。
async function readRows(
  reads: ReadModel,
  id: string,
  fromSeq: number,
  request: LogRowsRequest,
): Promise<EventRow[]> {
  const whole =
    request.fromSeq === undefined && request.toSeq === undefined && request.condition === undefined;
  if (request.payload && whole) return await reads.getEventRows(id);
  const seq = reads.columns.event.seq;
  const window =
    request.toSeq === undefined ? gte(seq, fromSeq) : between(seq, fromSeq, request.toSeq - 1);
  const condition = request.condition === undefined ? window : E.and(window, request.condition);
  if (request.payload) return await reads.selectEventRows(id, condition);
  const metas = await reads.selectEventMetas(id, condition);
  // 窄读补齐成同一份行形状：调用方不必为了「只有坐标」再分一条路。
  return metas.map((meta) => ({
    fEventId: "",
    fSequence: meta.seq,
    fType: meta.type,
    fKind: "",
    fRole: "",
    fName: "",
    fActionId: "",
    fCreatedAt: meta.time,
    fData: "",
    fSurfaceOp: meta.surfaceOp,
  }));
}

/**
 * 压缩段给出的读边界：`fromSeq` 落在某段起点之前时抬到段起点，落在段内就跳过整段。
 *
 * 段是按压缩发生的顺序**铺满**过去的（`[上一段 end + 1, 这次压缩的 seq]`），所以段之前的行已经没有可读的。
 * @param segments - 本会话的压缩段（段号升序）。
 * @param fromSeq - 请求的窗口起点。
 * @returns 抬高后的起点。
 */
export function segmentFloor(segments: readonly SegmentRow[], fromSeq: number): number {
  for (const segment of segments) {
    if (fromSeq < segment.fStartSeq) return segment.fStartSeq;
    if (fromSeq <= segment.fEndSeq) return segment.fEndSeq + 1;
  }
  return fromSeq;
}
