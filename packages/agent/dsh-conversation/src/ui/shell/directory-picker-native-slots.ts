// 侧栏「添加工作区」的目录选择（client 行）：打开**宿主屏幕上**的系统目录对话框。
//
// home 在对话域：它是会话界面的 UI 行（要 `UiWorkspace` 与 `slots`），不是 workspace 域的能力。
//
// 交互归上游：占用项是上游 `NativeDirectoryFlow`（无渲染，`open` 上升沿调一次 pick），
// pick 走 `uiWorkspace.pickDirectory()` → `remote.directoryPicker.pick()` → 宿主 native chooser。
//
// 为什么不用上游 `directory-picker-auto` 那一路：标准装配里四个 directory-flow 洞的占用项由
// `dsh-host-directory-picker-auto` 的浏览器半（`DirectoryFlowOutlet`）注册，再按权限选 `directory.browser.native`
// 这个 Factory；本仓不装 auto 那一行（见 `vendor/steps/prebuild.ts` 的 exclude 表），所以由本行直接拿上游
// `NativeDirectoryFlow` 把洞占上。`ui-directory-picker-native` 自己的 `apply` 只注册那个 Factory、不占洞，
// 所以这里不走它。
import { NativeDirectoryFlow } from "@deepseek-ai/dsh-client-ui-directory-picker-native/src/client/flow.ts";
import { inject, Injectable, type OnDispose, type OnInit } from "@morlay/zephyr";

import { UiWorkspace } from "@morlay/dsh-conversation/contract";
import { Slots } from "@morlay/zephyr-ui/contract";

/** 占用项的注入面（与上游 `NativeFlowInjected` 同形）。 */
interface NativeFlowFace {
  pick: () => Promise<string | null>;
}

@Injectable()
export class DirectoryPickerNativeSlots implements OnInit, OnDispose {
  private readonly slots = inject(Slots);

  private readonly uiWorkspace = inject(UiWorkspace);

  private readonly disposers: (() => void)[] = [];

  /** 正在飞的那次选择：并发/重复的 `pick` 共用它（一次点击只该有一个宿主请求）。 */
  private pending: Promise<string | null> | undefined;

  /** 上一次「用户取消」的时间：同一次交互里 owner 会重开 flow，别让选择器跟着再弹一次。 */
  private cancelledAt = 0;

  /** 取消后的抖动窗口（毫秒）：窗口内的重复 `pick` 直接按取消处理。 */
  private static readonly CANCEL_DEBOUNCE_MS = 300;

  /**
   * **稳定的** `pick` 引用：上游 `NativeDirectoryFlow` 的 effect 依赖 `[open, pick]`，
   * 每次渲染换一个新函数会让它在 `open` 抖动时反复触发——真机上表现为刷屏的 `directoryPicker/pick`。
   *
   * 同一次选择也只发一个请求：失败时上游 owner 会把 flow 重新打开（它假定 native 只会「成功/取消」），
   * 没有这层合并就会在失败路径上连发请求。
   */
  private readonly face: NativeFlowFace = {
    pick: () => {
      if (this.pending !== undefined) return this.pending;
      // 取消后 owner 会重开 flow（上游假定 native 只会「成功/取消」，取消也走同一条重开路径）：
      // 这里挡住紧随其后的重复调用，别让系统对话框连弹两次。
      if (Date.now() - this.cancelledAt < DirectoryPickerNativeSlots.CANCEL_DEBOUNCE_MS) {
        return Promise.resolve(null);
      }
      const attempt = this.uiWorkspace
        .pickDirectory()
        .then((path) => {
          if (path === null) this.cancelledAt = Date.now();
          return path;
        })
        .finally(() => {
          if (this.pending === attempt) this.pending = undefined;
        });
      this.pending = attempt;
      return attempt;
    },
  };

  onInit(): void {
    // 两个洞（都用同一个占用组件，各自的 `slots.inject` 等父条目的 children 声明）：
    // - `sidebar.workspaces.directoryFlow`：`WorkspaceBrowser` 的加号按钮看它的占用数；
    // - `workspace.dialogs.directoryFlow`：0.4 新增，编辑工作区对话框的「添加文件夹」——空着时对话框不显示它
    //   （上游 guide `workspace-client-environments` 要求目录选择器提供方把它填上）。
    // `conversation.hero.workspace.directoryFlow` 与 `workspace.picker.directoryFlow` 两个洞本仓自 0.3 起有意未填
    // （本仓的「选工作区」不走那两个目录流面）；换用 `auto` 那一行时四个洞一起交回它。
    const holes = [
      "sidebar.workspaces.directoryFlow",
      "workspace.dialogs.directoryFlow",
    ] as const;
    for (const hole of holes) {
      this.disposers.push(
        this.slots.inject(hole, () =>
          this.slots.register({ name: hole, inject: () => this.face }, NativeDirectoryFlow),
        ),
      );
    }
  }

  onDispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
  }
}
