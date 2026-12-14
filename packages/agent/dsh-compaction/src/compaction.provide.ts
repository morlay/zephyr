import { provide } from "@morlay/zephyr";
import { CompactionBasic } from "./basic.service.ts";
import { CommandCompact } from "./command.service.ts";
import { ImageOffload } from "./image-offload.service.ts";
import { ToolResultPrunerDefault } from "./tool-result-pruner.service.ts";

/**
 * 压缩域的**唯一装配入口**（包根）：主体压缩、图片外置、工具结果裁剪、`/compact` 命令。
 *
 * 四条行属同一个域，装配面一行装完；要剔某条用 `without(实现类)`。
 */
export const provideCompaction = provide([
  CompactionBasic,
  ImageOffload,
  ToolResultPrunerDefault,
  CommandCompact,
]);
