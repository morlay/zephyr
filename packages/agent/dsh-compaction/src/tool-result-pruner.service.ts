// 工具结果裁剪（工具/策略实现行）。
import { Injectable, inject, type Context } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import UpstreamToolResultPruner from "@deepseek-ai/dsh-compaction-tool-result-pruner";
import { ToolResultPruner } from "@morlay/dsh-compaction/contract";
import { TokenMeter } from "@morlay/dsh-session/contract";

@Injectable()
// 行类名带 `Default`：契约类占着 `ToolResultPruner` 这个名字（同名两处转出＝TS2308）。
export class ToolResultPrunerDefault extends fromCordis(
  ToolResultPruner,
  UpstreamToolResultPruner,
) {
  tokenMeter = inject(TokenMeter);

  override async onInit(ctx: Context): Promise<void> {
    await this.mount(ctx, undefined, { tokenMeter: this.tokenMeter });
  }
}
