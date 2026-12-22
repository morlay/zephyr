// patch 阶段的收尾（不属于某个补丁目录）：改包 `exports` 指到源码面、删上游全部 tsconfig、翻历史页预算。
// 顺序：`exports` 要在所有补丁之后（补丁会改包清单），删 tsconfig 在最后（口径唯一）。

import type { Step } from "../../.agents/skills/zephyr-upstream-sync/scripts/upstream-sync/src/steps.ts";

export const steps: Step[] = [
  {
    type: "exports",
    // 生成物出口：目标是 `prebuild` 阶段写出的 `.ts`（不是 `lib/*.js`），所以按出口名显式改指。
    generated: {
      "./typert": "./lib/typert.host.ts",
      "./client/typert": "./lib/typert.client.ts",
      "./remote": "./lib/typert.remote-client.ts",
    },
    // 出口名 ≠ 源文件名：这些出口的目标按包显式指定（`lib→src` 同构规则推不出来）。typert 分析
    // 要求每个 export 解析到**存在的**源文件，未映射的出口会让生成失败。
    explicit: {
      // **alpha.3 起包根不再是 client 面**：`ui-slots` / `ui-primitives` / `ui-dockkit` 的包根搬到
      // `src/index.js`（一个只导出空 `apply` 的宿主桩，供 source-launched Host 的 Loader 按包根加载
      // 那个 `immediately` 的 client row），React 面全部移到 `./client` → `src/client/index.ts`。
      // 上游这两个出口的 `types` 仍指 client 的声明（`lib/types/client/index.d.ts`），但**运行期**包根
      // 就是那个桩——上游自己的 1198 处 import 全走 `/client`，0 处走包根。
      // 源文件是 `.js`（上游故意不写 `.ts`，见那三个文件头），同构规则只探 `.ts`/`.tsx`，所以按包显式指。
      "@deepseek-ai/dsh-client-ui-slots": { ".": "./src/index.js" },
      "@deepseek-ai/dsh-client-ui-primitives": { ".": "./src/index.js" },
      "@deepseek-ai/dsh-client-ui-dockkit": { ".": "./src/index.js" },
      "@deepseek-ai/dsh-app-boot": {
        "./worker/profile-resolution-bootstrap": "./src/profile-resolution/worker-bootstrap.ts",
      },
      "@deepseek-ai/dsh-client-ui-theme": {
        "./brand-font.css": "./src/styles/brand-font.css",
      },
      "@deepseek-ai/dsh-host-directory-picker-native": {
        "./worker": "./src/win32-dialog-worker.ts",
      },
      "@deepseek-ai/dsh-subprocess-local": { "./runner": "./src/bin.ts" },
    },
  },
  // 删上游全部 tsconfig：口径唯一（按文件就近找 tsconfig 的工具只会读根上那一份）。
  { type: "rm", glob: "**/tsconfig*.json" },
  // 翻历史的页预算 500 → 50（跳转 200 → 50，`turnWindow.minMessages ≤ maxMessages`）：页太大把宿主内存与
  // SQLite 页缓存撑满（实测 7.42 MiB / 220 MB 分配 → 1.07 MiB / 32 MB）。
  {
    type: "text",
    file: "packages/api/session-controller/src/client/sessions/session.ts",
    pattern: "maxMessages: 500",
    to: "maxMessages: 50",
  },
  {
    type: "text",
    file: "packages/api/session-controller/src/client/sessions/session.ts",
    pattern: "JUMP_PAGE_MESSAGES = 200",
    to: "JUMP_PAGE_MESSAGES = 50",
  },
];
