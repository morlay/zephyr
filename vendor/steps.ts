// 上游同步的步骤清单：`patch` 改上游工作树，`prebuild` 生成源码面消费的产物、编译 native addon。
// 每一步的细节在补丁文件头注释里；`patch` 的顺序 = `steps/base.ts`（同步基线）→ `steps/build-adaptation.ts`（补丁全部在这儿聚合，
// 路径 `{上游 group}/{上游 pkg}/{topic}.patch`）→ `steps/post.ts`（收尾）。
//
// 执行器与步骤类型见 `.agents/skills/zephyr-upstream-sync/scripts/upstream-sync/src/steps.ts`；两阶段的语义与各步骤类型的判据在
// `zephyr-upstream-sync` 技能里。
import type { Step } from "../.agents/skills/zephyr-upstream-sync/scripts/upstream-sync/src/steps.ts";
import { steps as base } from "./steps/base.ts";
import { steps as buildAdaptation } from "./steps/build-adaptation.ts";
import { steps as post } from "./steps/post.ts";
import { steps as prebuildSteps } from "./steps/prebuild.ts";

// 从 sync 的干净基线跑一次（不是每条步骤都幂等）。
export const patch: Step[] = [...base, ...buildAdaptation, ...post];

// 前置是 sync + patch 的干净基线（上游 tsconfig 已在 patch 末尾删掉；typert 用自建的 AST 生成器）。
export const prebuild: Step[] = [...prebuildSteps];
