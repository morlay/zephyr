// 色阶（`color.scale.<色系>.<1..12>`）：**唯一分 light / dark 两套值的层**。
//
// 12 步语义按 Radix（1 app 底 / 2 弱化底 / 3 控件底 / 4 hover 底 / 5 active 底 / 6 弱边框 / 7 控件边框 /
// 8 强边框 / 9 solid / 10 solid hover / 11 弱文字 / 12 强文字）。
//
// 取值来源：**关键色参考上游** `ui-theme/src/styles/design-platform.css` 的静态色（gray = neutral-bluish / neutral
// 与 alpha 中性色；accent = deepseek 蓝 = business / link 蓝；red / amber / green / violet = 上游同名 static 色系），
// 未被上游覆盖的档按同色系亮度阶梯补齐（light：1 最浅 → 12 最深；dark：1 最深 → 12 最亮）。这是我们的 design
// system，语义以 `color-semantic.ts` 为准，**不逐条对齐上游 token**（上游语义层次太多，我们用 12 步合并 / 替代）。
//
// **主色不是 accent**：上游主色 `--dsw-alias-brand-primary` 是中性色（浅 neutral-bluish-1000 / 深 neutral-bluish-50），
// 对到我们 gray.12 的两侧（light 近乎黑 / dark 近乎白）；accent 色阶只承担 business / link 蓝（上游
// `--dsw-alias-state-business-primary` / `--dsw-alias-link` = deepseek-500 / 400）。
import type { ThemeVars } from "../tokens.ts";
import type { ThemeSides, ValueShapeOf } from "./types.ts";

/** 色阶（6 色系 × 12 步）的浅 / 深两套值。 */
export const colorScaleValues: ThemeSides<ValueShapeOf<ThemeVars["color"]["scale"]>> = {
  light: {
    gray: {
      "1": "#ffffff", // app 底（上游 --dsw-alias-bg-base）
      "2": "#f9fafb", // 弱化底 / 凹槽 / 骨架
      "3": "#f5f6f7", // 控件底（上游 --dsw-alias-bg-module-platform）
      "4": "rgba(38, 49, 72, 0.06)", // hover 底（上游 --dsw-alias-interactive-bg-hover）
      "5": "rgba(38, 49, 72, 0.1)", // active 底（上游 --dsw-alias-interactive-bg-active）
      "6": "rgba(0, 0, 0, 0.04)", // 弱边框（上游 --dsw-alias-border-l1）
      "7": "rgba(0, 0, 0, 0.1)", // 控件边框（上游 --dsw-alias-border-l2）
      "8": "rgba(0, 0, 0, 0.16)", // 强边框（上游 --dsw-alias-border-l4）
      "9": "#ebeef2", // solid：中性控件底 / 禁用底（上游 --dsw-alias-button-ghost-active-fill）
      "10": "#e1e5ee", // solid hover / 中性弱底（上游 --dsw-alias-label-dimmed 浅色）
      "11": "#81858c", // 弱文字（上游 --dsw-alias-label-tertiary）
      "12": "#0f1115", // 强文字 / 主色（上游 --dsw-alias-label-primary 与 --dsw-alias-brand-primary 的 neutral-bluish-1000）
    },
    accent: {
      "1": "#f5f9ff", // app 染色底
      "2": "#edf3fe", // 弱化底（上游 static deepseek-50）
      "3": "#e4edfd", // 控件底（上游 static deepseek-100）
      "4": "#d3e2ff", // hover 底（上游 static deepseek-200）
      "5": "#b7c8fe", // active 底（上游 static deepseek-300）
      "6": "#7aaaff", // 弱边框（上游 static deepseek-400）
      "7": "#5686fe", // 控件边框（上游 static deepseek-450）
      "8": "#3964fe", // 强边框 / 焦点环（上游 --dsw-alias-onboarding-accent）
      "9": "#4176e6", // solid：business / link 蓝，不是主色（上游 static deepseek-500 / --dsw-alias-state-business-primary）
      "10": "#2f5cc4", // solid hover
      "11": "#3566d6", // 弱文字（链接 / 语义文字）
      "12": "#0e3074", // 强文字（上游 static blue-900）
    },
    red: {
      "1": "#fef2f2", // app 染色底（上游 static red-50）
      "2": "#fee2e2", // 弱化底（上游 static red-100）
      "3": "#fecaca", // 控件底
      "4": "#fca5a5", // hover 底
      "5": "#f87171", // active 底
      "6": "#ef4444", // 弱边框（上游 static red-500）
      "7": "#e11d1d", // 控件边框
      "8": "#b91c1c", // 强边框
      "9": "#ec1313", // solid：错误主色（上游 static red-600 / --dsw-alias-state-error-primary）
      "10": "#f25a5a", // solid hover（上游 static red-400 / --dsw-alias-state-error-secondary）
      "11": "#991b1b", // 弱文字（语义错误文字）
      "12": "#570c0c", // 强文字（上游 static red-900）
    },
    amber: {
      "1": "#fffbeb", // app 染色底
      "2": "#fef5e7", // 弱化底（上游 static amber-100 / --dsw-alias-state-warn-tertiary）
      "3": "#fde9c8", // 控件底
      "4": "#fbd38d", // hover 底
      "5": "#f7ad31", // active 底（上游 static amber-400）
      "6": "#fbbf24", // 弱边框
      "7": "#dd8629", // 控件边框（上游 static amber-600 / --dsw-alias-state-warn-label）
      "8": "#b45309", // 强边框
      "9": "#f59e0b", // solid：警示主色（上游 static amber-500 / --dsw-alias-state-warn-primary）
      "10": "#d97706", // solid hover
      "11": "#92400e", // 弱文字
      "12": "#27241f", // 强文字（上游 static amber-900）
    },
    green: {
      "1": "#f0fdf4", // app 染色底
      "2": "#e6faed", // 弱化底（上游 static green-100 / --dsw-alias-state-success-tertiary）
      "3": "#bbf7d0", // 控件底
      "4": "#86efac", // hover 底
      "5": "#4ed17e", // active 底（上游 static green-400）
      "6": "#34d058", // 弱边框
      "7": "#16a34a", // 控件边框
      "8": "#15803d", // 强边框
      "9": "#22c55e", // solid：成功主色（上游 static green-500 / --dsw-alias-state-success-primary）
      "10": "#1a9c4e", // solid hover
      "11": "#166534", // 弱文字
      "12": "#14532d", // 强文字
    },
    violet: {
      "1": "#f5f3ff", // app 染色底
      "2": "#ede9fe", // 弱化底
      "3": "#ddd6fe", // 控件底
      "4": "#c4b5fd", // hover 底
      "5": "#a78bfa", // active 底（上游 static violet-400）
      "6": "#9b80fb", // 弱边框
      "7": "#8b5cf6", // 控件边框
      "8": "#5b21b6", // 强边框
      "9": "#7c3aed", // solid：信息主色（上游 static violet-600 / --dsw-alias-state-done-primary 浅色）
      "10": "#6b21a8", // solid hover
      "11": "#6d28d9", // 弱文字
      "12": "#4c1d95", // 强文字
    },
  },
  dark: {
    gray: {
      "1": "#151517", // app 底（上游 --dsw-alias-bg-base）
      "2": "#1f1f21", // 弱化底 / 凹槽 / 骨架
      "3": "#232325", // 控件底（上游 --dsw-alias-bg-layer-1）
      "4": "rgba(255, 255, 255, 0.08)", // hover 底（上游 --dsw-alias-interactive-bg-hover）
      "5": "rgba(255, 255, 255, 0.14)", // active 底（上游 --dsw-alias-interactive-bg-active）
      "6": "rgba(255, 255, 255, 0.06)", // 弱边框（上游 --dsw-alias-border-l1）
      "7": "rgba(255, 255, 255, 0.12)", // 控件边框（上游 --dsw-alias-border-l2）
      "8": "rgba(255, 255, 255, 0.2)", // 强边框（上游 --dsw-alias-border-l4）
      "9": "#43454a", // solid（上游 --dsw-alias-button-ghost-active-fill 深色）
      "10": "#525559", // solid hover / 中性弱底
      "11": "#adb2b8", // 弱文字（上游 --dsw-alias-label-tertiary）
      "12": "#f9fafb", // 强文字 / 主色（上游 --dsw-alias-label-primary 与 --dsw-alias-brand-primary 的 neutral-bluish-50）
    },
    accent: {
      "1": "#10151f", // app 染色底
      "2": "#162033", // 弱化底
      "3": "#1c2a44", // 控件底
      "4": "#283142", // hover 底（上游 static deepseek-900）
      "5": "#34415b", // active 底（上游 static deepseek-800）
      "6": "#4868b2", // 弱边框（上游 static deepseek-600）
      "7": "#4176e6", // 控件边框（上游 static deepseek-500）
      "8": "#5686fe", // 强边框 / 焦点环（上游 static deepseek-450）
      "9": "#7aaaff", // solid：business / link 蓝，不是主色（上游 static deepseek-400 / --dsw-alias-state-business-primary 深色）
      "10": "#5a8cf5", // solid hover
      "11": "#b7c8fe", // 弱文字（上游 static deepseek-300）
      "12": "#e4edfd", // 强文字（上游 static deepseek-100）
    },
    red: {
      "1": "#2a1113", // app 染色底
      "2": "#3b1517", // 弱化底
      "3": "#4d1a1c", // 控件底
      "4": "#6b2124", // hover 底
      "5": "#8c2a2e", // active 底
      "6": "#b83438", // 弱边框
      "7": "#d14046", // 控件边框
      "8": "#e04b4b", // 强边框
      "9": "#f25a5a", // solid：错误主色（上游 static red-400 / --dsw-alias-state-error-primary 深色）
      "10": "#ff6b6b", // solid hover
      "11": "#fca5a5", // 弱文字
      "12": "#fee2e2", // 强文字（上游 static red-100）
    },
    amber: {
      "1": "#241d12", // app 染色底
      "2": "#27241f", // 弱化底（上游 static amber-900 / --dsw-alias-state-warn-tertiary 深色）
      "3": "#3a2f1c", // 控件底
      "4": "#4d3a1f", // hover 底
      "5": "#6b4a1a", // active 底
      "6": "#8a5a12", // 弱边框
      "7": "#b45309", // 控件边框
      "8": "#dd8629", // 强边框（上游 static amber-600 / --dsw-alias-state-warn-label）
      "9": "#f59e0b", // solid：警示主色（上游 static amber-500 / --dsw-alias-state-warn-primary）
      "10": "#f7ad31", // solid hover（上游 static amber-400）
      "11": "#fbbf24", // 弱文字
      "12": "#fde9c8", // 强文字
    },
    green: {
      "1": "#0f2417", // app 染色底
      "2": "#233c2c", // 弱化底（上游 static green-900 / --dsw-alias-state-success-tertiary 深色）
      "3": "#1c3a26", // 控件底
      "4": "#24512f", // hover 底
      "5": "#2d6c3b", // active 底
      "6": "#2f8a45", // 弱边框
      "7": "#2ea043", // 控件边框
      "8": "#4ed17e", // 强边框（上游 static green-400）
      "9": "#22c55e", // solid：成功主色（上游 static green-500 / --dsw-alias-state-success-primary）
      "10": "#2ecc71", // solid hover
      "11": "#86efac", // 弱文字
      "12": "#bbf7d0", // 强文字
    },
    violet: {
      "1": "#191233", // app 染色底
      "2": "#211a3f", // 弱化底
      "3": "#2b2253", // 控件底
      "4": "#382b6b", // hover 底
      "5": "#4a368c", // active 底
      "6": "#6d4ce0", // 弱边框
      "7": "#8b5cf6", // 控件边框
      "8": "#9b80fb", // 强边框
      "9": "#a78bfa", // solid：信息主色（上游 static violet-400 / --dsw-alias-state-done-primary 深色）
      "10": "#b9a3fc", // solid hover
      "11": "#c4b5fd", // 弱文字
      "12": "#ede9fe", // 强文字
    },
  },
};
