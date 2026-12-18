import * as CommandCompactPlugin from "@deepseek-ai/dsh-command-compact";
import { Injectable } from "@morlay/zephyr";
import { fromCordis } from "@morlay/zephyr/compat";
import { Commands } from "@morlay/dsh-command/contract";
import { CompactionBasic } from "./basic.service.ts";

@Injectable()
export class CommandCompact extends fromCordis(CommandCompactPlugin, {
  deps: { commands: Commands, compaction: CompactionBasic },
}) {}
