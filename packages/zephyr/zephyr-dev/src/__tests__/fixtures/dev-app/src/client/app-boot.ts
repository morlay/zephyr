// 页面入口：内容不重要，起得来就行（本用例判的是 startDev 的会话面）。
document.querySelector("#root")!.textContent = "dev fixture";
// 形态判据读它：vite 的 `define` 按形态把 `process.env.NODE_ENV` 换成 development / production。
export const nodeEnv = process.env.NODE_ENV;
