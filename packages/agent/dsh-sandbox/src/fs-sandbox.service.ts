// 文件系统：上游 `SandboxedFileSystem` 经 `fromCordis` 接管。
import { SandboxedFileSystem } from "@deepseek-ai/dsh-fs-sandbox";
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Fs } from "@morlay/dsh-fs/contract";
import { SandboxPolicy } from "@morlay/dsh-sandbox/contract";

@Injectable()
export class FsSandbox extends fromCordis(Fs, SandboxedFileSystem) {
  sandboxPolicy = inject(SandboxPolicy);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { sandboxPolicy: this.sandboxPolicy });
  }
}
