// 「组面就位」的读口：装载行（`RemoteGroupsClient`）在组 `$mount` 之后登记，消费方只声明要哪一组。
//
// 为什么需要它：`remote.<组>` 是 `$mount` 之后才出现的动态面。旧读法让每个消费方各自
// `remoteNamespaceOf` + 判空 + 各自抛错，等就位的消费方还各自跑 50 轮 `setTimeout` 轮询。
// 这里把「就位没有 / 等一轮挂载 / 未就位的统一错误面」收成一处：
// - `faceOf`：同步读（就位即返回面；未就位 `undefined`）；
// - `when`：等一轮挂载完成（已就位即刻兑现；未就位最多等一个宏任务让出 + 在飞的那一轮）；
// - `requireNow` / `require`：读不到（或面缺本行要用的方法）就抛 `RemoteGroupNotReadyError`。
//
// 不引入容器、不改「数组顺序即装配顺序」：组的挂载仍由装载行按清单顺序做，读口只回答「那一面就位没有」。
// 客户端形态类（手里已有 `remote`、不注入读口）用同一文件的纯函数 `groupFaceOf` / `requireGroupFace`
// ——它们共用同一个错误面。
import { Injectable } from "@morlay/zephyr";
import type { RemoteClient } from "@morlay/zephyr-app/contract";
import { groupNameOfSubject, remoteNamespaceOf } from "./dynamic-face.ts";
import type { RemoteGroupSubject } from "./dynamic-face.ts";

export type { RemoteGroupSubject } from "./dynamic-face.ts";

/** 组面窄化：从方法表判出本行要的成员；返回 `undefined` 表示面不完整（缺方法）。 */
export type RemoteGroupNarrow<F> = (face: Record<string, unknown>) => F | undefined;

/** 组面未就位（或面不完整）的统一错误面：带组名，指向装配清单里的客户端形态行。 */
export class RemoteGroupNotReadyError extends Error {
  /** wire 上的组名（`remote.<组>` 里的那一段）。 */
  readonly group: string;

  /**
   * @param group - wire 上的组名。
   * @param detail - 这一次为什么读不到（还没挂上 / 面缺方法）。
   */
  constructor(group: string, detail: string) {
    super(
      `remote.${group} 还没就位：${detail}（装配清单里要有这一组的客户端形态——装载行按它挂 descriptor，且它排在本行之前）`,
    );
    this.name = "RemoteGroupNotReadyError";
    this.group = group;
  }
}

/**
 * 按窄化取面；窄化判不过抛 `RemoteGroupNotReadyError`。
 * @param name - wire 上的组名。
 * @param face - 已就位的方法表。
 * @param narrow - 窄化（省略时原样返回方法表）。
 * @returns 面或窄化后的类型。
 */
function narrowedOf<F>(
  name: string,
  face: Record<string, unknown>,
  narrow?: RemoteGroupNarrow<F>,
): Record<string, unknown> | F {
  if (narrow === undefined) return face;
  const narrowed = narrow(face);
  if (narrowed === undefined) {
    throw new RemoteGroupNotReadyError(name, "组面缺本行要用的方法（服务端版本不配对？）");
  }
  return narrowed;
}

/**
 * 组面就位的读口：装载行实现它（`RemoteGroupsClient extends RemoteGroupFaces`），消费方注入它。
 *
 * 注入它就会排到装载行之后（装配期的依赖边）——消费方不必再手写「等 50 轮」的轮询。
 */
@Injectable()
export abstract class RemoteGroupFaces {
  /**
   * 已就位的组面（同步读）。
   * @param group - 契约类（`@RemoteGroup` 装饰的类）或组名。
   * @returns 方法表；未就位 `undefined`。
   */
  abstract faceOf(group: RemoteGroupSubject): Record<string, unknown> | undefined;

  /**
   * 等这一组就位：已就位即刻兑现；否则等一轮挂载完成（没有后续轮次时一个宏任务后兑现）。
   * @param group - 契约类或组名。
   * @returns 就位（或本轮挂载结束）时兑现。
   */
  abstract when(group: RemoteGroupSubject): Promise<void>;

  /**
   * 等就位并取面；未就位或面缺方法抛 `RemoteGroupNotReadyError`。
   * @param group - 契约类或组名。
   * @returns 方法表。
   */
  require(group: RemoteGroupSubject): Promise<Record<string, unknown>>;
  /**
   * 等就位并取窄化后的面；未就位或面缺方法抛 `RemoteGroupNotReadyError`。
   * @param group - 契约类或组名。
   * @param narrow - 窄化（返回 `undefined` 表示面不完整）。
   * @returns 窄化后的面。
   */
  require<F>(group: RemoteGroupSubject, narrow: RemoteGroupNarrow<F>): Promise<F>;
  async require<F>(
    group: RemoteGroupSubject,
    narrow?: RemoteGroupNarrow<F>,
  ): Promise<Record<string, unknown> | F> {
    // 等的只是「就位」这一步；取面与窄化只有一处（`requireNow`）。
    await this.when(group);
    return narrow === undefined ? this.requireNow(group) : this.requireNow(group, narrow);
  }

  /**
   * 同步取面；未就位或面缺方法抛 `RemoteGroupNotReadyError`。
   * @param group - 契约类或组名。
   * @returns 方法表。
   */
  requireNow(group: RemoteGroupSubject): Record<string, unknown>;
  /**
   * 同步取窄化后的面；未就位或面缺方法抛 `RemoteGroupNotReadyError`。
   * @param group - 契约类或组名。
   * @param narrow - 窄化（返回 `undefined` 表示面不完整）。
   * @returns 窄化后的面。
   */
  requireNow<F>(group: RemoteGroupSubject, narrow: RemoteGroupNarrow<F>): F;
  requireNow<F>(
    group: RemoteGroupSubject,
    narrow?: RemoteGroupNarrow<F>,
  ): Record<string, unknown> | F {
    const name = groupNameOfSubject(group);
    const face = this.faceOf(group);
    if (face === undefined) throw new RemoteGroupNotReadyError(name, "组面还没挂上");
    return narrowedOf(name, face, narrow);
  }
}

/**
 * 从 `RemoteClient` 直接读一个组面（未就位 `undefined`）：给持有 `remote` 的客户端形态类。
 * @param remote - `RemoteClient` 契约实例。
 * @param group - 契约类或组名。
 * @returns 方法表；未就位 `undefined`。
 */
export function groupFaceOf(
  remote: RemoteClient,
  group: RemoteGroupSubject,
): Record<string, unknown> | undefined;
/**
 * 从 `RemoteClient` 直接读窄化后的组面（未就位或面不完整 `undefined`）。
 * @param remote - `RemoteClient` 契约实例。
 * @param group - 契约类或组名。
 * @param narrow - 窄化（返回 `undefined` 表示面不完整）。
 * @returns 窄化后的面；未就位或面不完整 `undefined`。
 */
export function groupFaceOf<F>(
  remote: RemoteClient,
  group: RemoteGroupSubject,
  narrow: RemoteGroupNarrow<F>,
): F | undefined;
export function groupFaceOf<F>(
  remote: RemoteClient,
  group: RemoteGroupSubject,
  narrow?: RemoteGroupNarrow<F>,
): Record<string, unknown> | F | undefined {
  const face = remoteNamespaceOf(remote, group);
  if (face === undefined || narrow === undefined) return face;
  return narrow(face);
}

/**
 * 从 `RemoteClient` 直接取组面；未就位抛 `RemoteGroupNotReadyError`（与读口同一错误面）。
 * @param remote - `RemoteClient` 契约实例。
 * @param group - 契约类或组名。
 * @returns 方法表。
 */
export function requireGroupFace(
  remote: RemoteClient,
  group: RemoteGroupSubject,
): Record<string, unknown>;
/**
 * 从 `RemoteClient` 直接取窄化后的组面；未就位或面不完整抛 `RemoteGroupNotReadyError`。
 * @param remote - `RemoteClient` 契约实例。
 * @param group - 契约类或组名。
 * @param narrow - 窄化（返回 `undefined` 表示面不完整）。
 * @returns 窄化后的面。
 */
export function requireGroupFace<F>(
  remote: RemoteClient,
  group: RemoteGroupSubject,
  narrow: RemoteGroupNarrow<F>,
): F;
export function requireGroupFace<F>(
  remote: RemoteClient,
  group: RemoteGroupSubject,
  narrow?: RemoteGroupNarrow<F>,
): Record<string, unknown> | F {
  const name = groupNameOfSubject(group);
  const face = remoteNamespaceOf(remote, group);
  if (face === undefined) throw new RemoteGroupNotReadyError(name, "组面还没挂上");
  return narrowedOf(name, face, narrow);
}

/**
 * 判一个组面答不答得出这几个成员（类型收窄）：`narrow` 回调与用例共用一份判据——
 * 读口内部不调它（读口只认 `narrow` 回调的结论）。
 * @param face - 方法表（或 `undefined`）。
 * @param members - 调用方要用的方法名。
 * @returns 答得出这些方法为 `true`。
 */
export function hasGroupMembers<T extends object>(
  face: Record<string, unknown> | undefined,
  members: readonly string[],
): face is T & Record<string, unknown> {
  return (
    face !== undefined && members.every((name) => typeof Reflect.get(face, name) === "function")
  );
}
