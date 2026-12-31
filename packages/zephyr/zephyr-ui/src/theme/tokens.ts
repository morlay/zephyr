// our design system 的契约树与主题契约 `vars`。
//
// 命名模型（Radix 12 步色阶 × Spectrum 2 三元命名 × Park UI 树形）：
//   · `color.scale.<色系>.<1..12>`：唯一的分模式层（light/dark 两套值），色系 ∈ {gray, accent, red, amber, green, violet}；
//     12 步语义按 Radix（1 app 底 / 2 弱化底 / 3 控件底 / 4 hover 底 / 5 active 底 / 6 弱边框 / 7 控件边框 /
//     8 强边框 / 9 solid / 10 solid hover / 11 弱文字 / 12 强文字），每档的实际取值与来源见 `values/color-scale.ts`。
//   · `color.semantic.<property>.<semantic>.<role>`：property ∈ {background, content, border}，
//     semantic ∈ {neutral, primary, accent, danger, warning, success, info}（中性省略 semantic、无歧义处省略 role），
//     role ∈ {default, hover, active, subtle, strong, disabled, on}；**单值**（不进 light/dark）：值引用 `color.scale.*`，
//     light/dark 只在色阶里分岔，所以语义值同一份、深色作用域内自动跟随。
//   · 尺度域（typography / space / radius / shadow / motion / focusRing / opacity / zIndex）：单值，不进 light/dark。
//
// leaf 是 our 变量名 `zui-<path kebab>`（`mapFn` 原样返回）→ `vars.color.semantic.background.base` 编译成
// `var(--zui-color-semantic-background-base)`：变量名只由 our 语义 path 决定，与上游变量名无关；
// 上游 `--dsw-*` 的运行时映射 / 复写是后续阶段（现在不做）。
import { createGlobalThemeContract } from "@vanilla-extract/css";

/**
 * our 契约树（`createGlobalThemeContract` 的第一参数）：leaf = our 变量名（`zui-<path kebab>`），
 * 共 193 个 leaf。
 */
export const THEME_TOKEN_NAMES = {
  color: {
    scale: {
      gray: {
        "1": "zui-color-scale-gray-1",
        "2": "zui-color-scale-gray-2",
        "3": "zui-color-scale-gray-3",
        "4": "zui-color-scale-gray-4",
        "5": "zui-color-scale-gray-5",
        "6": "zui-color-scale-gray-6",
        "7": "zui-color-scale-gray-7",
        "8": "zui-color-scale-gray-8",
        "9": "zui-color-scale-gray-9",
        "10": "zui-color-scale-gray-10",
        "11": "zui-color-scale-gray-11",
        "12": "zui-color-scale-gray-12",
      },
      accent: {
        "1": "zui-color-scale-accent-1",
        "2": "zui-color-scale-accent-2",
        "3": "zui-color-scale-accent-3",
        "4": "zui-color-scale-accent-4",
        "5": "zui-color-scale-accent-5",
        "6": "zui-color-scale-accent-6",
        "7": "zui-color-scale-accent-7",
        "8": "zui-color-scale-accent-8",
        "9": "zui-color-scale-accent-9",
        "10": "zui-color-scale-accent-10",
        "11": "zui-color-scale-accent-11",
        "12": "zui-color-scale-accent-12",
      },
      red: {
        "1": "zui-color-scale-red-1",
        "2": "zui-color-scale-red-2",
        "3": "zui-color-scale-red-3",
        "4": "zui-color-scale-red-4",
        "5": "zui-color-scale-red-5",
        "6": "zui-color-scale-red-6",
        "7": "zui-color-scale-red-7",
        "8": "zui-color-scale-red-8",
        "9": "zui-color-scale-red-9",
        "10": "zui-color-scale-red-10",
        "11": "zui-color-scale-red-11",
        "12": "zui-color-scale-red-12",
      },
      amber: {
        "1": "zui-color-scale-amber-1",
        "2": "zui-color-scale-amber-2",
        "3": "zui-color-scale-amber-3",
        "4": "zui-color-scale-amber-4",
        "5": "zui-color-scale-amber-5",
        "6": "zui-color-scale-amber-6",
        "7": "zui-color-scale-amber-7",
        "8": "zui-color-scale-amber-8",
        "9": "zui-color-scale-amber-9",
        "10": "zui-color-scale-amber-10",
        "11": "zui-color-scale-amber-11",
        "12": "zui-color-scale-amber-12",
      },
      green: {
        "1": "zui-color-scale-green-1",
        "2": "zui-color-scale-green-2",
        "3": "zui-color-scale-green-3",
        "4": "zui-color-scale-green-4",
        "5": "zui-color-scale-green-5",
        "6": "zui-color-scale-green-6",
        "7": "zui-color-scale-green-7",
        "8": "zui-color-scale-green-8",
        "9": "zui-color-scale-green-9",
        "10": "zui-color-scale-green-10",
        "11": "zui-color-scale-green-11",
        "12": "zui-color-scale-green-12",
      },
      violet: {
        "1": "zui-color-scale-violet-1",
        "2": "zui-color-scale-violet-2",
        "3": "zui-color-scale-violet-3",
        "4": "zui-color-scale-violet-4",
        "5": "zui-color-scale-violet-5",
        "6": "zui-color-scale-violet-6",
        "7": "zui-color-scale-violet-7",
        "8": "zui-color-scale-violet-8",
        "9": "zui-color-scale-violet-9",
        "10": "zui-color-scale-violet-10",
        "11": "zui-color-scale-violet-11",
        "12": "zui-color-scale-violet-12",
      },
    },
    semantic: {
      background: {
        base: "zui-color-semantic-background-base",
        subtle: "zui-color-semantic-background-subtle",
        surface: "zui-color-semantic-background-surface",
        raised: "zui-color-semantic-background-raised",
        sunken: "zui-color-semantic-background-sunken",
        overlay: "zui-color-semantic-background-overlay",
        selection: "zui-color-semantic-background-selection",
        skeleton: "zui-color-semantic-background-skeleton",
        disabled: "zui-color-semantic-background-disabled",
        neutral: {
          default: "zui-color-semantic-background-neutral-default",
          hover: "zui-color-semantic-background-neutral-hover",
          active: "zui-color-semantic-background-neutral-active",
          subtle: "zui-color-semantic-background-neutral-subtle",
        },
        // 主色：中性黑 / 白对偶（M3 primary 口径；浅色黑底、深色白底），不是色阶里的 accent（business 蓝）。
        primary: {
          default: "zui-color-semantic-background-primary-default",
          hover: "zui-color-semantic-background-primary-hover",
          active: "zui-color-semantic-background-primary-active",
        },
        accent: {
          default: "zui-color-semantic-background-accent-default",
          hover: "zui-color-semantic-background-accent-hover",
          active: "zui-color-semantic-background-accent-active",
          subtle: "zui-color-semantic-background-accent-subtle",
        },
        danger: {
          default: "zui-color-semantic-background-danger-default",
          hover: "zui-color-semantic-background-danger-hover",
          active: "zui-color-semantic-background-danger-active",
          subtle: "zui-color-semantic-background-danger-subtle",
        },
        warning: {
          default: "zui-color-semantic-background-warning-default",
          subtle: "zui-color-semantic-background-warning-subtle",
        },
        success: {
          default: "zui-color-semantic-background-success-default",
          subtle: "zui-color-semantic-background-success-subtle",
        },
        info: {
          default: "zui-color-semantic-background-info-default",
          subtle: "zui-color-semantic-background-info-subtle",
        },
      },
      content: {
        primary: "zui-color-semantic-content-primary",
        secondary: "zui-color-semantic-content-secondary",
        tertiary: "zui-color-semantic-content-tertiary",
        disabled: "zui-color-semantic-content-disabled",
        inverse: "zui-color-semantic-content-inverse",
        link: "zui-color-semantic-content-link",
        linkHover: "zui-color-semantic-content-link-hover",
        accent: "zui-color-semantic-content-accent",
        danger: "zui-color-semantic-content-danger",
        warning: "zui-color-semantic-content-warning",
        success: "zui-color-semantic-content-success",
        info: "zui-color-semantic-content-info",
        onPrimary: "zui-color-semantic-content-on-primary",
        onAccent: "zui-color-semantic-content-on-accent",
        onDanger: "zui-color-semantic-content-on-danger",
        onWarning: "zui-color-semantic-content-on-warning",
        onSuccess: "zui-color-semantic-content-on-success",
        onInfo: "zui-color-semantic-content-on-info",
      },
      border: {
        subtle: "zui-color-semantic-border-subtle",
        default: "zui-color-semantic-border-default",
        strong: "zui-color-semantic-border-strong",
        focus: "zui-color-semantic-border-focus",
        disabled: "zui-color-semantic-border-disabled",
        accent: "zui-color-semantic-border-accent",
        danger: "zui-color-semantic-border-danger",
        warning: "zui-color-semantic-border-warning",
        success: "zui-color-semantic-border-success",
        info: "zui-color-semantic-border-info",
      },
    },
  },
  typography: {
    fontFamily: {
      sans: "zui-typography-font-family-sans",
      mono: "zui-typography-font-family-mono",
    },
    fontSize: {
      xs: "zui-typography-font-size-xs",
      sm: "zui-typography-font-size-sm",
      md: "zui-typography-font-size-md",
      lg: "zui-typography-font-size-lg",
      xl: "zui-typography-font-size-xl",
      "2xl": "zui-typography-font-size-2xl",
      "3xl": "zui-typography-font-size-3xl",
    },
    lineHeight: {
      xs: "zui-typography-line-height-xs",
      sm: "zui-typography-line-height-sm",
      md: "zui-typography-line-height-md",
      lg: "zui-typography-line-height-lg",
      xl: "zui-typography-line-height-xl",
      "2xl": "zui-typography-line-height-2xl",
      "3xl": "zui-typography-line-height-3xl",
    },
    fontWeight: {
      regular: "zui-typography-font-weight-regular",
      medium: "zui-typography-font-weight-medium",
      semibold: "zui-typography-font-weight-semibold",
      bold: "zui-typography-font-weight-bold",
    },
    letterSpacing: {
      tight: "zui-typography-letter-spacing-tight",
      normal: "zui-typography-letter-spacing-normal",
    },
  },
  space: {
    "1": "zui-space-1",
    "2": "zui-space-2",
    "3": "zui-space-3",
    "4": "zui-space-4",
    "5": "zui-space-5",
    "6": "zui-space-6",
    "7": "zui-space-7",
    "8": "zui-space-8",
    "9": "zui-space-9",
    "10": "zui-space-10",
    "11": "zui-space-11",
    "12": "zui-space-12",
  },
  radius: {
    xs: "zui-radius-xs",
    sm: "zui-radius-sm",
    md: "zui-radius-md",
    lg: "zui-radius-lg",
    xl: "zui-radius-xl",
    full: "zui-radius-full",
  },
  shadow: {
    xs: "zui-shadow-xs",
    sm: "zui-shadow-sm",
    md: "zui-shadow-md",
    lg: "zui-shadow-lg",
    xl: "zui-shadow-xl",
  },
  motion: {
    duration: {
      fast: "zui-motion-duration-fast",
      normal: "zui-motion-duration-normal",
      slow: "zui-motion-duration-slow",
    },
    ease: {
      standard: "zui-motion-ease-standard",
      decelerate: "zui-motion-ease-decelerate",
      accelerate: "zui-motion-ease-accelerate",
    },
  },
  focusRing: {
    width: "zui-focus-ring-width",
    offset: "zui-focus-ring-offset",
    color: "zui-focus-ring-color",
  },
  opacity: {
    disabled: "zui-opacity-disabled",
    stateHover: "zui-opacity-state-hover",
    stateActive: "zui-opacity-state-active",
  },
  zIndex: {
    dropdown: "zui-z-index-dropdown",
    sticky: "zui-z-index-sticky",
    overlay: "zui-z-index-overlay",
    modal: "zui-z-index-modal",
    popover: "zui-z-index-popover",
    toast: "zui-z-index-toast",
  },
} as const;

/** our 主题契约（`mapFn` 原样返回 our 变量名 → `vars.<path>` = `var(--zui-<path kebab>)`）。 */
export const vars = createGlobalThemeContract(THEME_TOKEN_NAMES, (value) => value ?? "");

/** 契约对象的类型（组件里接一份 `vars`，或给值树 / 面板做类型约束时用）。 */
export type ThemeVars = typeof vars;
