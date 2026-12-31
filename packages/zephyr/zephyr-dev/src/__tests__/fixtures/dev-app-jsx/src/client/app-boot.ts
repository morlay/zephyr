// 页面入口引一个**带 JSX** 的模块：JSX 的运行时由 vite 按形态（nodeEnv）决定。
// 判据读的就是 `probe.tsx` 的转译产物（production 走 `jsx-runtime`、development 走 `jsx-dev-runtime`）。
export { jsxProbe } from "./probe.tsx";
export const nodeEnv = process.env.NODE_ENV;
