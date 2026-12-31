// theming 侧边栏：主题偏好、字号 / 字体、token 覆盖层（全部经现成的 `ThemeClient` 服务）。
//
// 服务的取得方式是仓库既有形态：座位行（`GalleryPageSeat`）用 `inject(ThemeClient)` 拿到实例，
// 经 props 传给 React 组件（与设置页壳 / 布局行同一条路，不自造全局、不读 Context）。
//
// token 目录来自 `@morlay/zephyr-ui/theme` 的 `THEME_TOKENS`（our design system 手写在 zephyr-ui 的 `src/theme/`；
// 目录与默认值从契约树与值树派生，不由上游 `--dsw-*` 目录给）；覆盖层写的是 our 变量名（`--zui-…`，body inline style
// 覆盖主题规则）；字号范围与角色来自 gallery 的 `../theme.ts`（`FONT_ROLES` / `FONT_SIZE_SPECS`）。
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ThemeSnapshot, ThemeTokenOverrides } from "../theme.ts";
import { FONT_ROLES, FONT_SIZE_SPECS, type FontRole } from "../theme.ts";
import type { ThemeClient } from "@morlay/zephyr-ui/contract";
import { Button, Input, Stack, Text } from "@morlay/zephyr-ui";

import { THEME_TOKENS } from "@morlay/zephyr-ui/theme";
import {
  blockStyle,
  collapsedStyle,
  errorStyle,
  fieldStyle,
  headStyle,
  labelStyle,
  pairStyle,
  sidebarStyle,
  statusStyle,
  tokenDefaultStyle,
  tokenListStyle,
  tokenMetaStyle,
  tokenNameStyle,
  tokenRowStyle,
} from "./theming.css.ts";

/** 覆盖层的 identity（`overrideTokens(source, …)` 的 `source`：同 source 再调整体替换旧层）。 */
export const GALLERY_OVERRIDE_SOURCE = "ui-gallery";

/** 一个 token 的编辑草稿（light / dark 一对）。 */
interface TokenDraft {
  readonly light: string;
  readonly dark: string;
}

type TokenDrafts = Readonly<Record<string, TokenDraft>>;

/** theming 侧边栏的 props。 */
export interface GalleryThemingPanelProps {
  /** 主题服务（`provideUi()` 的 `ThemeDefault` 行从上游接管）。 */
  readonly theme: ThemeClient;
  /** 当前主题快照（由陈列页从 `theme.getTheme()` 读并随操作刷新）。 */
  readonly snapshot: ThemeSnapshot;
  /** 主题投影的 DOM 读数（陈列页在每次写操作后读，用来核对 ThemePresenter 真的写了 document）。 */
  readonly domSummary: string;
  /** 通知上层重新读快照与 DOM 读数（每次写操作之后调）。 */
  readonly onChanged: () => void;
}

/**
 * 错误对象 → 可读消息。
 * @param error - 抛出来的值。
 * @returns 消息文本。
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 一个 token 的编辑是否进入覆盖层：浅 / 深必须成对填（`ThemeClient.overrideTokens` 收的是 `{ light, dark }` 对，
 * 只填一侧会让另一套配色不可读）。
 * @param draft - 草稿。
 * @returns 覆盖值；还没填齐时 `undefined`。
 */
function overrideOfDraft(
  draft: TokenDraft,
): { readonly light: string; readonly dark: string } | undefined {
  const light = draft.light.trim();
  const dark = draft.dark.trim();
  if (light === "" || dark === "") return undefined;
  return { light, dark };
}

/**
 * 画 theming 侧边栏（可折叠）。
 * @param props - 主题服务、快照与刷新回调。
 * @returns 侧边栏。
 */
export function GalleryThemingPanel({
  theme,
  snapshot,
  domSummary,
  onChanged,
}: GalleryThemingPanelProps): ReactNode {
  const [open, setOpen] = useState(true);
  const [filter, setFilter] = useState("");
  const [drafts, setDrafts] = useState<TokenDrafts>({});
  const [sizeDrafts, setSizeDrafts] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(FONT_ROLES.map((role) => [role, String(snapshot.fontSizes[role])])),
  );
  const [familyDrafts, setFamilyDrafts] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(FONT_ROLES.map((role) => [role, snapshot.fontFamilies[role]])),
  );
  const [error, setError] = useState<string | null>(null);
  const disposerRef = useRef<(() => void) | null>(null);
  // 目录是 our design system 的 token 表（从契约树派生的 `THEME_TOKENS`，模块常量）：不走上游 `exportInspectTokens()`
  // （那是上游变量名）。

  // 卸载时撤掉自己叠的覆盖层（HMR / 切页不留残层）。
  useEffect(
    () => () => {
      disposerRef.current?.();
      disposerRef.current = null;
    },
    [],
  );

  const filtered = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (needle === "") return THEME_TOKENS;
    return THEME_TOKENS.filter(
      (token) =>
        token.name.toLowerCase().includes(needle) || token.path.toLowerCase().includes(needle),
    );
  }, [filter]);

  /**
   * 把草稿压成覆盖层并实时生效（`overrideTokens` 同 source 再调会整体替换旧层）。
   * @param next - 最新的 token 草稿表。
   */
  const applyOverrides = (next: TokenDrafts): void => {
    const tokens: ThemeTokenOverrides = {};
    for (const token of THEME_TOKENS) {
      const draft = next[token.name];
      if (draft === undefined) continue;
      const pair = overrideOfDraft(draft);
      if (pair === undefined) continue;
      tokens[token.name] = { light: pair.light, dark: pair.dark };
    }
    try {
      if (Object.keys(tokens).length === 0) {
        disposerRef.current?.();
        disposerRef.current = null;
      } else {
        disposerRef.current = theme.overrideTokens(GALLERY_OVERRIDE_SOURCE, tokens);
      }
      setError(null);
    } catch (caught) {
      setError(messageOf(caught));
    }
    onChanged();
  };

  /**
   * 编辑一个 token 的一个色档。
   * @param name - token 名。
   * @param mode - `light` 或 `dark`。
   * @param value - 输入值。
   */
  const editToken = (name: string, mode: "light" | "dark", value: string): void => {
    const previous = drafts[name] ?? { light: "", dark: "" };
    const next: TokenDrafts = { ...drafts, [name]: { ...previous, [mode]: value } };
    setDrafts(next);
    applyOverrides(next);
  };

  /** 重置覆盖层：撤掉自己那一层并清空草稿。 */
  const resetOverrides = (): void => {
    disposerRef.current?.();
    disposerRef.current = null;
    setDrafts({});
    setError(null);
    onChanged();
  };

  /**
   * 写一个角色的字号（夹到 `FONT_SIZE_SPECS` 的范围内再写）。
   * @param role - 字号角色。
   * @param raw - 输入框里的文本。
   */
  const commitFontSize = (role: FontRole, raw: string): void => {
    const spec = FONT_SIZE_SPECS[role];
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return;
    const px = Math.min(spec.max, Math.max(spec.min, parsed));
    try {
      theme.setFontSize(role, px);
      setError(null);
    } catch (caught) {
      setError(messageOf(caught));
    }
    onChanged();
  };

  /**
   * 写一个角色的字体表（空串恢复内置栈）。
   * @param role - 字体角色。
   * @param value - 输入值。
   */
  const commitFontFamily = (role: FontRole, value: string): void => {
    try {
      theme.setFontFamily(role, value);
      setError(null);
    } catch (caught) {
      setError(messageOf(caught));
    }
    onChanged();
  };

  if (!open) {
    return (
      <aside
        className={`${sidebarStyle} ${collapsedStyle}`}
        data-role="gallery-theming"
        data-open="false"
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setOpen(true);
          }}
        >
          主题工具
        </Button>
      </aside>
    );
  }

  return (
    <aside className={sidebarStyle} data-role="gallery-theming" data-open="true">
      <div className={headStyle}>
        <Text size="sm" weight="medium">
          主题工具（ThemeClient）
        </Text>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setOpen(false);
          }}
        >
          收起
        </Button>
      </div>

      <Stack gap={4}>
        <Text size="xs" tone="tertiary">
          当前偏好：{snapshot.preference} · 生效主题：{snapshot.active.id}（
          {snapshot.active.colorScheme}）· revision {String(snapshot.revision)}
        </Text>
        <span className={statusStyle} data-role="gallery-theming-dom">
          DOM 投影：{domSummary}
        </span>
      </Stack>

      <div className={blockStyle}>
        <Text size="sm" weight="medium">
          字号（setFontSize）
        </Text>
        {FONT_ROLES.map((role) => {
          const spec = FONT_SIZE_SPECS[role];
          return (
            <div key={role} className={fieldStyle}>
              <span className={labelStyle}>
                {role}：{spec.min}–{spec.max}px，默认 {spec.default}px（当前{" "}
                {snapshot.fontSizes[role]}px）
              </span>
              <Input
                type="number"
                min={spec.min}
                max={spec.max}
                step={1}
                aria-label={`${role} 字号`}
                value={sizeDrafts[role] ?? ""}
                onChange={(event) => {
                  const value = event.target.value;
                  setSizeDrafts({ ...sizeDrafts, [role]: value });
                  commitFontSize(role, value);
                }}
              />
            </div>
          );
        })}
      </div>

      <div className={blockStyle}>
        <Text size="sm" weight="medium">
          字体（setFontFamily，空串恢复内置栈）
        </Text>
        {FONT_ROLES.map((role) => (
          <div key={role} className={fieldStyle}>
            <span className={labelStyle}>
              {role}（当前：
              {snapshot.fontFamilies[role] === "" ? "内置栈" : snapshot.fontFamilies[role]}）
            </span>
            <Input
              aria-label={`${role} 字体`}
              placeholder="PingFang SC, sans-serif"
              value={familyDrafts[role] ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                setFamilyDrafts({ ...familyDrafts, [role]: value });
                commitFontFamily(role, value);
              }}
            />
          </div>
        ))}
      </div>

      <div className={blockStyle}>
        <div className={headStyle}>
          <Text size="sm" weight="medium">
            token 覆盖层（overrideTokens("{GALLERY_OVERRIDE_SOURCE}")）
          </Text>
          <Button variant="ghost" size="sm" onClick={resetOverrides}>
            重置覆盖层
          </Button>
        </div>
        <Text size="xs" tone="tertiary">
          共 {String(THEME_TOKENS.length)} 个 token（our theming 的 token 目录 THEME_TOKENS）；浅 /
          深必须成对填才进覆盖层 （覆盖层写的是 our 变量名 --zui-*，body inline style
          覆盖主题规则）。
        </Text>
        <Input
          aria-label="过滤 token"
          placeholder="过滤 token 名或路径…"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
          }}
        />
        {error === null ? null : (
          <span className={errorStyle} data-role="gallery-theming-error">
            {error}
          </span>
        )}
        <div className={tokenListStyle}>
          {filtered.map((token) => {
            const draft = drafts[token.name] ?? { light: "", dark: "" };
            const defaults = token.default;
            const current = snapshot.active.tokens[token.name];
            return (
              <div
                key={token.name}
                className={tokenRowStyle}
                data-role="gallery-token-row"
                data-token={token.name}
              >
                <div className={tokenMetaStyle}>
                  <span className={tokenNameStyle}>{token.name}</span>
                  <Text size="xs" tone="tertiary">
                    {token.path}（{token.group} · {token.type}，浅 / 深需成对）
                  </Text>
                  {defaults === undefined ? (
                    <span className={tokenDefaultStyle}>无默认值</span>
                  ) : (
                    <span className={tokenDefaultStyle}>
                      默认 浅：{defaults.light} ｜ 深：{defaults.dark}
                    </span>
                  )}
                  {current === undefined ? null : (
                    <span className={tokenDefaultStyle}>当前生效：{current}</span>
                  )}
                </div>
                <div className={pairStyle}>
                  <div className={fieldStyle}>
                    <span className={labelStyle}>light</span>
                    <Input
                      aria-label={`${token.name} light`}
                      placeholder={defaults?.light ?? "CSS 值"}
                      value={draft.light}
                      onChange={(event) => {
                        editToken(token.name, "light", event.target.value);
                      }}
                    />
                  </div>
                  <div className={fieldStyle}>
                    <span className={labelStyle}>dark</span>
                    <Input
                      aria-label={`${token.name} dark`}
                      placeholder={defaults?.dark ?? "CSS 值"}
                      value={draft.dark}
                      onChange={(event) => {
                        editToken(token.name, "dark", event.target.value);
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
