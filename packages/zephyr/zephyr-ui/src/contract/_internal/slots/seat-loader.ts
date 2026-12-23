// 按需加载的**加载壳**：座位用 `seatLoader()` 说「这一格的组件要到首次渲染才拉」，装配期照旧同步注册
// 一个加载壳（地址表与 `selectPanel` 的校验仍然同步），首次渲染这一格时才请求。
//
// 三态：加载中渲染骨架、reject 渲染错误态与重试按钮（重试再触发一次 loader）、成功后渲染解析出的
// 组件（收到的 props 原样转给它）。缓存挂在座位实例上：同一座位的多次渲染不重复请求，卸载随实例一起丢。
//
// 住 contract 面（与 `SlotSeat` 同面）：`SlotSeat.onInit` 是它唯一的消费者——跨到 `ui/` 既没有合法
// 说明符（跨面要包名出口），`contract → ui` 又会与 `ui → contract` 成环。
import { createElement, useEffect, useState } from "react";
import type { FunctionComponent, ReactNode } from "react";
import { messageOf } from "../shape.ts";
import type { SeatLoaderModule, SlotComponent } from "./slot.ts";

/** 骨架的 `data-role`（加载中）。 */
export const SEAT_SKELETON_ROLE = "seat-skeleton";

/** 错误态的 `data-role`（加载失败）。 */
export const SEAT_LOAD_ERROR_ROLE = "seat-load-error";

/** 一个座位的加载缓存：座位实例持有它（生命周期 = 装配行）。 */
export interface SeatLoaderCache {
  /** 已解析出的组件；成功后填上，二次渲染不再请求。 */
  component?: SlotComponent<never>;
  /** 正在进行的那次请求：预取与加载壳共用它，同一次加载不重复发请求。 */
  pending?: Promise<SeatLoaderModule> | undefined;
}

/** 按需加载的 loader：**首次需要时才调**它（调一次就发一次请求）。 */
export type SeatLoaderLoad = () => Promise<SeatLoaderModule>;

/** 一次按需加载的登记（加载壳与路由预取共用同一份 loader 与缓存）。 */
export interface SeatLoaderRegistration {
  /** 位置键（`@Slot` 元数据的 key）。 */
  readonly positionKey: string;
  /** 条目身份（`list` 的 `id` 或 `keyed` 的键；`single` 位置没有）。 */
  readonly entry: string | undefined;
  /** loader。 */
  readonly load: SeatLoaderLoad;
  /** 已解析组件的缓存（与加载壳同一份）。 */
  readonly cache: SeatLoaderCache;
}

/**
 * 一个 loader 的结果 → 组件。
 * @param module - `import()` 的结果（组件本身，或带 `default` 的模块）。
 * @returns 组件。
 */
function componentOf(module: SeatLoaderModule): SlotComponent<never> {
  return typeof module === "function" ? module : module.default;
}

/**
 * 一个座位这次的加载请求：已经有进行中的那一次就复用它。
 * @param cache - 这个座位的加载缓存。
 * @param load - loader。
 * @returns 这次加载的 Promise。
 */
function pendingOf(cache: SeatLoaderCache, load: SeatLoaderLoad): Promise<SeatLoaderModule> {
  cache.pending ??= load();
  return cache.pending;
}

/**
 * 预取一个座位的 loader（路由层进入页面时用）：已解析过的组件不再请求；失败**不抛**
 * （加载壳渲染时会给出错误态与重试）。
 * @param registration - 那个座位的加载登记。
 * @returns 这次预取的 Promise（永远 resolve）。
 */
export function prefetchSeatLoader(registration: SeatLoaderRegistration): Promise<void> {
  const { cache, load } = registration;
  if (cache.component !== undefined) return Promise.resolve();
  const settle = (module: SeatLoaderModule): void => {
    cache.component = componentOf(module);
    cache.pending = undefined;
  };
  let pending: Promise<SeatLoaderModule>;
  try {
    pending = pendingOf(cache, load);
  } catch {
    return Promise.resolve();
  }
  return pending.then(settle, () => {
    cache.pending = undefined;
  });
}

/**
 * 造一个座位的加载壳组件。
 * @param seatName - 座位类名（错误文案点名用）。
 * @param load - loader（首次渲染才调）。
 * @param cache - 这个座位的加载缓存。
 * @returns 要注册进位置的组件。
 */
export function seatLoaderShellOf(
  seatName: string,
  load: SeatLoaderLoad,
  cache: SeatLoaderCache,
): SlotComponent<object> {
  /**
   * 加载壳：首次渲染触发 loader，之后按三态渲染。
   * @param props - 该位置给的全部 props（成功后原样转给解析出的组件）。
   * @returns 渲染结果。
   */
  function SeatLoaderShell(props: object): ReactNode {
    const [attempt, setAttempt] = useState(0);
    // 组件是函数：`useState` 的懒初始化与 `setState` 的 updater 都会「调用」函数参数，所以一律包一层。
    const [component, setComponent] = useState<SlotComponent<never> | undefined>(
      () => cache.component,
    );
    const [failure, setFailure] = useState<string | undefined>(undefined);
    useEffect(() => {
      const cached = cache.component;
      if (cached !== undefined) {
        setComponent(() => cached);
        return () => {};
      }
      let active = true;
      setFailure(undefined);
      const report = (reason: unknown): void => {
        if (!active) return;
        setFailure(`${seatName} 加载失败：${messageOf(reason)}`);
      };
      let pending: Promise<SeatLoaderModule>;
      try {
        // 预取已经发起的那次请求直接复用；失败后（待决的 Promise 清掉了）重试会重新调 loader。
        pending = pendingOf(cache, load);
      } catch (error) {
        report(error);
        return () => {
          active = false;
        };
      }
      void pending.then(
        (module) => {
          if (!active) return undefined;
          const resolved = componentOf(module);
          cache.component = resolved;
          cache.pending = undefined;
          setComponent(() => resolved);
          return undefined;
        },
        (reason: unknown) => {
          cache.pending = undefined;
          report(reason);
          return undefined;
        },
      );
      return () => {
        active = false;
      };
    }, [attempt]);

    if (component !== undefined) {
      return renderResolved(component, props);
    }
    if (failure !== undefined) {
      return createElement(
        "div",
        { "data-role": SEAT_LOAD_ERROR_ROLE, role: "alert" },
        createElement("span", null, failure),
        createElement(
          "button",
          {
            type: "button",
            "data-role": "button",
            onClick: () => {
              setAttempt((previous) => previous + 1);
            },
          },
          "重试",
        ),
      );
    }
    return createElement("div", { "data-role": SEAT_SKELETON_ROLE, "aria-busy": true });
  }
  return SeatLoaderShell;
}

/**
 * 把该位置的 props 原样交给解析出的组件。
 *
 * `SlotComponent<never>` 的 props 参数是底类型（它要收下任何具体组件的 props 形状），调用点因此没有
 * 不带断言的合法写法：这里只放宽参数类型，不改运行期。
 * @param component - 解析出的组件。
 * @param props - 该位置给的全部 props。
 * @returns 渲染结果。
 */
function renderResolved(component: SlotComponent<never>, props: object): ReactNode {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 见上：props 参数是底类型，没有无断言的调用形态
  return createElement(component as FunctionComponent<object>, props);
}
