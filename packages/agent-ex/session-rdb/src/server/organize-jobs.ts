// 整理作业的**内存**作业表：一个端点实例一份，重启即失（用户重按即可，不为它造持久化）。
//
// 为什么需要它：6 GB 库上整理是十几分钟的动作，同步跑完才返回的话页面整段卡死、也不知道在干什么。
// 现在 `POST /maintenance-jobs` 只**登记**作业并立即返回 `jobId`，进度由 `GET /maintenance-jobs/{jobId}` 轮询。
// 同一时刻只允许一个整理作业（`begin` 遇到在跑的就把它的 id 交回去，重复提交等于订阅）。
// 取消仍走 `POST /jobs/{jobId}/cancel`（`SessionAdminJobs` 的 AbortController）：这里只镜像状态。
//
// 状态与阶段直接用 wire 形状（从 `@morlay/session-rdb/endpoint` 取）：宿主产出、页面消费的是同一份。
import type {
  SessionOrganizeReportValue,
  SessionOrganizeStage,
  SessionOrganizeStatusValue,
} from "@morlay/session-rdb/endpoint";

interface JobState {
  readonly jobId: string;
  readonly startedAt: number;
  stage: SessionOrganizeStage;
  finishedAt: number | undefined;
  error: { code: string; message: string } | undefined;
  report: SessionOrganizeReportValue | undefined;
  progress: { done: number; total: number } | undefined;
}

export class OrganizeJobs {
  private readonly jobs = new Map<string, JobState>();

  private running: string | undefined;

  /**
   * 登记一条整理作业。
   * @param jobId - 调用方给的作业身份（省略时宿主铸一个）。
   * @returns 真正在跑的那个作业 id：已有作业在跑时就是它（重复提交等于订阅）。
   */
  begin(jobId: string): string {
    const running = this.running;
    if (running !== undefined) {
      const state = this.jobs.get(running);
      if (state !== undefined && state.finishedAt === undefined) return running;
    }
    this.running = jobId;
    this.jobs.set(jobId, {
      jobId,
      startedAt: Date.now(),
      stage: "queued",
      finishedAt: undefined,
      error: undefined,
      report: undefined,
      progress: undefined,
    });
    return jobId;
  }

  /**
   * 推进一步。
   * @param jobId - 作业身份。
   * @param stage - 新阶段。
   */
  stage(jobId: string, stage: SessionOrganizeStage): void {
    const state = this.jobs.get(jobId);
    if (state === undefined || state.finishedAt !== undefined) return;
    state.stage = stage;
  }

  /**
   * 更新**当前阶段**的进度（每批一次）：页面据此画确定进度条。
   * @param jobId - 作业身份。
   * @param progress - 已处理 / 总数。
   */
  progressOf(jobId: string, progress: { done: number; total: number }): void {
    const state = this.jobs.get(jobId);
    if (state === undefined || state.finishedAt !== undefined) return;
    state.progress = progress;
  }

  /**
   * 收口（成功）。
   * @param jobId - 作业身份。
   * @param report - 整理结果。
   */
  finish(jobId: string, report: SessionOrganizeReportValue): void {
    const state = this.jobs.get(jobId);
    if (state === undefined) return;
    state.stage = "done";
    state.report = report;
    state.finishedAt = Date.now();
    if (this.running === jobId) this.running = undefined;
  }

  /**
   * 收口（失败 / 取消）：错误码原样带上（页面按码给文案）。
   * @param jobId - 作业身份。
   * @param error - 失败原因与域码。
   */
  fail(jobId: string, error: { code: string; message: string }): void {
    const state = this.jobs.get(jobId);
    if (state === undefined) return;
    state.stage = "failed";
    state.error = error;
    state.finishedAt = Date.now();
    if (this.running === jobId) this.running = undefined;
  }

  /**
   * 读一条作业的状态。
   * @param jobId - 作业身份。
   * @returns 状态；不认识的 id 给 undefined。
   */
  status(jobId: string): SessionOrganizeStatusValue | undefined {
    const state = this.jobs.get(jobId);
    if (state === undefined) return undefined;
    const end = state.finishedAt ?? Date.now();
    return {
      jobId: state.jobId,
      stage: state.stage,
      elapsedMs: end - state.startedAt,
      done: state.finishedAt !== undefined,
      ...(state.error === undefined ? {} : { error: state.error }),
      ...(state.progress === undefined ? {} : { progress: state.progress }),
      ...(state.report === undefined ? {} : { report: state.report }),
    };
  }
}
