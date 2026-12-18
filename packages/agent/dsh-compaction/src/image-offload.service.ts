// ImageOffload（图片外置）：大图落盘、prompt 里留引用。
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import * as ImageOffloadPlugin from "@deepseek-ai/dsh-compaction-image-offload";
import { Agents } from "@morlay/dsh-agent/contract";
import { Sessions } from "@morlay/dsh-session/contract";

@Injectable()
export class ImageOffload extends fromCordis(ImageOffloadPlugin, {
  deps: { agents: Agents, sessions: Sessions },
}) {}
