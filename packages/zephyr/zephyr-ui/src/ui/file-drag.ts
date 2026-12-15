// 文件拖拽行（上游 ui-file-drag 的行为 + 座位）：
//   - FileDragBehavior：契约面（prepare / read）与失败提示快照；
//   - FileDragFeedbackSeat：`shell.overlay` 的失败提示座位（组件 + 注入面）；
// 字典 FileDragDictionary 是生成物（./locales），数据在 @LocaleNamespace 上由机制自动注册。
import { createSnapshotStore } from "@deepseek-ai/dsh-client-store";
import {
  FileDragFeedback,
  type FileDragFailure,
} from "@deepseek-ai/dsh-client-ui-file-drag/src/client/feedback.tsx";
import { FileTransfers } from "@deepseek-ai/dsh-client-ui-file-drag/src/client/transfers.ts";
import type { DesktopFileDrag } from "@deepseek-ai/dsh-util-file-drag";
import { inject, Injectable, type Context, type OnInit } from "@morlay/zephyr";
import { FileDragClient, Seat, SlotSeat, isRecord, propertyOf } from "@morlay/zephyr-ui/contract";
import { FileDragDictionary } from "./locales/dsh-client-ui-file-drag.locales.ts";
import { ShellOverlayEntries, ShellOverlaySlot } from "./slots/dsh-client-ui-layout.slots.ts";

/** 文件准备与失败上报的回调面：就是契约面 `FileDragClient["actions"]`（形状归上游声明，这里只给个短名字）。 */
type FileDragActions = FileDragClient["actions"];

/** 桌面壳的拖拽桥（`globalThis.dshDesktop`，协议版本 1）。 */
interface DesktopBridge {
  readonly protocolVersion: number;
  readonly fileDrag?: DesktopFileDrag;
}

/**
 * 值是不是桌面壳桥。
 * @param value - `globalThis.dshDesktop` 的读值。
 * @returns 是则为 true。
 */
function isDesktopBridge(value: unknown): value is DesktopBridge {
  return isRecord(value) && value["protocolVersion"] === 1;
}

/**
 * 值是不是桌面拖拽实现（结构判据：有 `prepare`）。
 * @param value - 桥上的 `fileDrag`。
 * @returns 是则为 true。
 */
function isDesktopFileDrag(value: unknown): value is DesktopFileDrag {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "prepare") === "function"
  );
}

/** 当前运行环境（桌面壳）里的文件拖拽实现，没有就是 `undefined`。 */
function desktopFileDragOf(): DesktopFileDrag | undefined {
  const bridge: unknown = propertyOf(globalThis, "dshDesktop");
  if (!isDesktopBridge(bridge)) return undefined;
  return isDesktopFileDrag(bridge.fileDrag) ? bridge.fileDrag : undefined;
}

/**
 * 文件拖拽的行为类（单例，同时就是 `fileDrag` 契约面）。
 */
@Injectable()
export class FileDragBehavior extends FileDragClient implements OnInit {
  /** 失败提示快照（浮层订阅它）。 */
  readonly failure = createSnapshotStore<FileDragFailure | null>(null);

  /** 应用内文件准备与失败上报。 */
  readonly actions: FileDragActions;

  /** 按应用内令牌取回原文件。 */
  readonly read = (transfer: DataTransfer): File | undefined => this.transfers.read(transfer);

  /** 字典令牌（`inject(字典类)` 得字典实例，`.t` 是翻译函数）。 */
  private readonly dictionary = inject(FileDragDictionary);

  private readonly transfers = new FileTransfers(desktopFileDragOf(), () => {
    this.reportFailure();
  });

  private sequence = 0;

  constructor() {
    super();
    this.actions = {
      prepare: (source, signal) => this.transfers.prepare(source, signal),
      reportFailure: () => {
        this.reportFailure();
      },
    };
  }

  onInit(ctx: Context): void {
    ctx.effect(() => () => {
      this.transfers.dispose();
      this.dismiss();
    });
  }

  /** 关掉失败提示。 */
  dismiss(): void {
    this.failure.set(null);
  }

  private reportFailure(): void {
    this.failure.set({ text: this.dictionary.t("failed"), sequence: ++this.sequence });
  }
}

/** 失败提示的座位：`shell.overlay` 的 `file-drag.feedback` 条目（组件 + 注入面）。 */
@Seat(ShellOverlaySlot, { entry: { id: ShellOverlayEntries.fileDragFeedback } })
export class FileDragFeedbackSeat extends SlotSeat<typeof ShellOverlaySlot> {
  private readonly behavior = inject(FileDragBehavior);

  protected override seatComponent() {
    return FileDragFeedback;
  }

  protected override seatInject() {
    return {
      hooks: { failure: this.behavior.failure },
      dismiss: () => this.behavior.dismiss(),
    };
  }
}
