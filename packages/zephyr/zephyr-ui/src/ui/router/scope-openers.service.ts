// `ScopeOpeners` 契约的实现：按作用域名存的 opener 表（装配行生命周期，随行撤销）。
//
// 由 `provideRouter()` 的清单提供（路由行之外的行也能注入它去注册自己作用域的 opener）。
import { Injectable } from "@morlay/zephyr";
import { ScopeOpeners, type ScopeOpener, type SlotScopeName } from "@morlay/zephyr-ui/contract";

/** 注册表：作用域名 → opener。 */
@Injectable()
export class ScopeOpenersDefault extends ScopeOpeners {
  private readonly openers = new Map<SlotScopeName, ScopeOpener>();

  override register(scope: SlotScopeName, opener: ScopeOpener): () => void {
    if (this.openers.has(scope))
      throw new Error(`[router] 作用域 "${scope}" 的 opener 已经注册过（同一 scope 只能一个）`);
    this.openers.set(scope, opener);
    return () => {
      if (this.openers.get(scope) === opener) this.openers.delete(scope);
    };
  }

  override open(scope: SlotScopeName, key: string): void {
    // 没有该作用域的注册就跳过（不抛）：装了路由行但那个域没装，是正常装配。
    const opener = this.openers.get(scope);
    if (opener === undefined) return;
    // 容忍异步 / 失败：首帧会话目录还没就绪时 opener 会同步抛或拒 Promise——这里不 await、不冒泡
    // （冒泡会打断装配期 `sync()` 让整页白屏）；目录就绪 / 作用域键变化后路由行会再投射一次。
    try {
      void Promise.resolve(opener.open(key)).catch(() => {});
    } catch {
      // 同步失败同样吞掉（同上）。
    }
  }
}
