// `SettingDocumentSource` 的**适配行**：把整份文档读口桥接给 `SettingDefault` 的同一份内存文档。
//
// 为什么不把 `snapshot` 直接写在投影契约上（框架层红线④）：上游 `SettingsForms` 的服务面上没有这个成员，
// dsh 形态下 `inject(Settings)` 拿到的是**上游实例**——多出来的成员在那里就是 `undefined`，而类型上看不出来。
//
// 为什么桥接而不是各存一份：文档（与它的 revision）owner 只有 `SettingDefault` 一处（它负责 diff 与落盘）；
// 这份适配行只转发，没有自己的状态。注入的是契约 `Settings`，装配里它就是同一个实例。
import { inject, Injectable, type OnInit } from "@morlay/zephyr";
import { SettingDocumentSource, Settings, type SettingDocument } from "@morlay/zephyr-app";
import { SettingDefault } from "./setting.service.ts";

/** 整份配置文档的读口（上游没有这个成员，见契约面的文件头）。 */
@Injectable()
export class SettingDocumentDefault extends SettingDocumentSource implements OnInit {
  private readonly settings = inject(Settings);

  /** 文档本体（`onInit` 时认形态认下来；它就是同一份 `settings` 实例）。 */
  private document!: SettingDefault;

  /**
   * 认形态：整份文档只由 `SettingDefault` 持有（它管 diff 与落盘）。
   *
   * 换一个 `Settings` 实现时这里 fail loud：退化成空文档的后果是「读不到用户配置、控制台干净」，
   * 那种症状离装配点很远（`settingRow` 把空层合进行 config，`settings/describe` 全是默认值）。
   */
  onInit(): void {
    if (!(this.settings instanceof SettingDefault))
      throw new Error(
        `settingDocument 的 settings 不是 ${SettingDefault.name}（拿到 ${this.settings?.constructor?.name}）：` +
          "整份文档读口由它桥接，换实现要同时换这一行",
      );
    this.document = this.settings;
  }

  /**
   * 当前的用户层文档（副本，改它不影响落盘）。
   * @returns 用户层文档。
   */
  snapshot(): SettingDocument {
    return this.document.snapshot();
  }
}
