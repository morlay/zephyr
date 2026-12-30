// 工作区配置：**唯一**配置面（`package.json` 的 `dsh` 段不再被读）。
//
// 最小配置：只要服务端入口、页面入口与静态面。`dev` / `build` / `preview` 永远存在。
import { zephyrClientViteConfig } from "@morlay/zephyr-dev/build";
import type { ZephyrConfig } from "@morlay/zephyr-cli";

export default {
  // 服务端入口：导出（或 (mode) => ）一份 provider 清单；生命周期归 CLI。
  server: { entry: "./src/server.ts" },
  // 页面与前端入口：root 是本目录（HTML 里写的是 ./app-boot.ts）。
  client: {
    entry: "./src/client/index.html",
    // 静态面按框架的解析规则产出（alias / define / 装饰器）：片段在这里展开，产物位置由 CLI 叠上去。
    vite: zephyrClientViteConfig({ repoRoot: import.meta.dirname }),
  },
  // dev 落在工作区的 .dsh-store。
  dataDir: "workspace",
} satisfies ZephyrConfig;
