# 如何写（扩展层）

通用部分（接缝、分层、包出口、命名）在[根规范](../../../../.agents/standards/HOW_TO_WRITE.md)与[浏览器半怎么写](../../../../.agents/standards/UI_MODULE.md)；这里只写 `packages/agent-ex/*` 特有的约束。

## 业务 UI 不写样式（同能力层）

1. 本层的页面（`session-rdb` 的对话管理、`session-mode` 的右栏面板与 composer 座位）只组合 `@morlay/zephyr-ui` 的组件 / 原语（`Stack` / `Row` / `Text` / `Button` / `PageLayout` / `SegmentedControl` …）；确需布局细节写同目录 `*.css.ts`（vanilla-extract `style()` + our vars，`vars` 取 `@morlay/zephyr-ui/theme/tokens`）。
2. 写法、允许字面量与审阅项在[能力层的如何写](../../../agent/.agents/standards/HOW_TO_WRITE.md)（一节讲完，不在这里抄第二遍）。
3. **禁止**：本层 `src/**` 的自研 `*.module.css` / 裸 `*.css`；`.tsx` 的 JSX `style=`；源码（注释除外）的 `--dsw-*`；未登记在 `STYLE_VAR_ALLOW` 的 `--dsh-*`；`.css.ts` 受管属性（颜色 / 字号 / 行高 / 字重 / 间距 / 圆角 / 阴影）的裸字面量。
4. **判据**：`just audit` 的「业务 UI 不写样式」（实现在[业务样式的判据](../../../../devpackages/devkit/src/audit/business-styles.ts)）必须 ✓；用例在 `business-styles.spec.ts`。
