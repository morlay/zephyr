// 本包 client 半用到的组件样式是上游那套 CSS Modules（`*.module.css`，dev 的联邦打包与构建期都支持、
// 并转出类名映射）：bundler 解析得动，TS 需要这份 ambient 声明把它定成「有一个 class 映射的模块」。
// 与 `@morlay/zephyr-ui` 的 `src/css-modules.d.ts` 同一份口径。
declare module "*.module.css" {
  const classes: Readonly<Record<string, string | undefined>>;
  export default classes;
}
