// `fileReferences` 组的**宿主面**：wire 端点由本行导出，候选逻辑一行不写（转发上游实现）。
//
// 文件名跟着组名走（判据守「组名 → 三个面的文件名」这条映射）：组是 `fileReferences`，所以这一份叫
// `file-references.endpoint.ts`。清单在 `api-session.provide.ts`。
//
// **为什么这一组要自己声明宿主面**（`sessionReferenceResolver` 那组只做适配就够）：上游把 `@Remote('list')`
// 标在**基类** `FileReferenceService.remoteList` 上，跑起来的实例是它的子类 `LocalFileReferenceService`；
// 网关的 SRC 回退只读**直接原型**（`remoteMethods()` 取 `Object.getPrototypeOf(service)`），基类上的标记
// 扫不到——没有这一行，`fileReferences/list` 一直回 `gateway/invocation-unavailable`。
// 上游那份 descriptor 产物也借不上：`lib/typert.remote-client.ts` / `lib/typert.host.ts` 都 import 了
// **未声明**的 `zod`（`@deepseek-ai/dsh-file-reference` 的 `dependencies` 里没有它，vendor 只读），
// 运行期一 import 就是 `Cannot find package 'zod'`。
//
// 于是按本仓「自派发组」的口径（`toolResults` / `workspace` 同一写法）：组名、wire 参数名
// （`agentId` / `query`）都读生成契约 `FileReferencesEndpoint`（生成器照上游 descriptor 抄的），
// 登记交给框架装载入口（`provideRemoteGroups()` → `registerRemoteGroup`），本文件只多做一件上游
// descriptor 里写死的事——把 wire 的 `agentId` 解析成 `Agent` 再转发。
import type { FileReferenceCandidate } from "@deepseek-ai/dsh-file-reference/types";
import { Agents } from "@morlay/dsh-agent/contract";
import { FileReferences } from "@morlay/dsh-conversation/contract";
import { FileReferencesEndpoint } from "@morlay/dsh-conversation/endpoint";
import { SessionId } from "@morlay/dsh-session/endpoint";
import { inject, Injectable } from "@morlay/zephyr";
import { RemoteGroup } from "@morlay/zephyr-app/contract";

/**
 * `fileReferences` 组的宿主实现：`@` 引用的候选（上游 `LocalFileReferenceService` 的搜索结果）。
 */
@RemoteGroup()
@Injectable()
export class FileReferencesEndpointRow extends FileReferencesEndpoint {
  /** agent 注册表：wire 上是 `agentId`，上游实现要的是 `Agent`（上游 descriptor 里 lookup 那一步）。 */
  private readonly agents = inject(Agents);
  /** 候选来源：上游实现（`FileReferenceServiceRow` 装的那一份），本行只转发。 */
  private readonly references = inject(FileReferences);

  /**
   * 按查询词列出某个 agent 工作目录下的文件与目录候选。
   * @param agentId - wire 的 `agentId`（会话身份；上游按它查 agent）。
   * @param query - `@` 之后的路径文本。
   * @param signal - wire 的取消信号。
   * @returns 上游实现给出的候选（路径 + 类型）。
   */
  override async list(
    agentId: SessionId,
    query: string,
    signal: AbortSignal,
  ): Promise<FileReferenceCandidate[]> {
    // wire 上是裸字符串，边界处铸一次品牌；查不到 agent 就明说，不替调用方猜。
    const agent = this.agents.get(SessionId(String(agentId)));
    if (agent === undefined)
      throw new Error(
        `fileReferences/list：wire 上的 agentId 没有对应的活跃 agent：${String(agentId)}`,
      );
    return await this.references.remoteList(agent, query, signal);
  }
}
